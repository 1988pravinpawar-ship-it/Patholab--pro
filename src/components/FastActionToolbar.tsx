import React from 'react';
import { UserPlus, Save, Printer, ReceiptIndianRupee, Columns2 } from 'lucide-react';

interface FastActionToolbarProps {
  onSave: () => void;
  onPrintReport: () => void;
  onPrintInvoice: () => void;
  onNewPatient: () => void;
  isSplitView: boolean;
  onToggleSplitView: () => void;
  patientName: string;
  netPayable?: number;
  resultsCount: number;
  language: 'mr' | 'en';
  hiddenUiModules?: string[];
}

export const FastActionToolbar: React.FC<FastActionToolbarProps> = ({
  onSave,
  onPrintReport,
  onPrintInvoice,
  onNewPatient,
  isSplitView,
  onToggleSplitView,
  patientName,
  netPayable = 0,
  resultsCount,
  language,
  hiddenUiModules = [],
}) => {
  const isMr = language === 'mr';
  const isHidden = (id: string) => hiddenUiModules.includes(id);

  return (
    <div className="bg-[#17324D] text-white rounded-xl border border-[#2B4C6F] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
      <div className="flex items-center gap-2 min-w-0">
        <div className="text-xs sm:text-sm flex items-center gap-1.5 min-w-0">
          <span className="text-slate-300 font-medium whitespace-nowrap">
            {isMr ? 'रुग्ण:' : 'Patient:'}
          </span>
          <strong className="text-white font-bold truncate max-w-[200px]">
            {patientName && patientName.trim() ? patientName : isMr ? 'नवीन रुग्ण' : 'New Patient'}
          </strong>
          {resultsCount > 0 && (
            <span className="text-slate-200 font-medium whitespace-nowrap tabular-nums">
              · {resultsCount} {isMr ? 'चाचण्या' : 'tests'} ·{' '}
              <strong className="text-emerald-300 font-mono">₹{netPayable}</strong>
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center flex-wrap gap-1.5 shrink-0">
        {!isHidden('toolbar-new-patient') && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onNewPatient}
            className="min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 bg-[#1E3F60] hover:bg-[#264F77] text-white font-bold text-xs sm:text-sm rounded-lg border border-[#35618C] transition cursor-pointer whitespace-nowrap shrink-0"
            title={isMr ? 'नवीन रुग्ण नोंदणी (F3 / Ctrl+N)' : 'New Patient (F3 / Ctrl+N)'}
          >
            <UserPlus className="w-3.5 h-3.5 text-teal-300" />
            <span>{isMr ? 'नवीन रुग्ण' : 'New'}</span>
            <kbd className="hidden lg:inline-block bg-[#102438] text-slate-200 px-1 rounded text-[11px] font-mono">
              F3
            </kbd>
          </button>
        )}

        <button
          id="fast-save-button"
          type="button"
          tabIndex={-1}
          onClick={onSave}
          className="min-h-[34px] flex items-center gap-1.5 px-3 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-xs sm:text-sm rounded-lg border border-teal-400/50 transition cursor-pointer whitespace-nowrap shrink-0"
          title={isMr ? 'रिपोर्ट सेव्ह करा (F2 / Ctrl+S)' : 'Save Report (F2 / Ctrl+S)'}
        >
          <Save className="w-3.5 h-3.5 text-white" />
          <span>{isMr ? 'सेव्ह' : 'Save'}</span>
          <kbd className="hidden lg:inline-block bg-[#0A534E] text-teal-100 px-1 rounded text-[11px] font-mono">
            F2
          </kbd>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={onPrintReport}
          className="min-h-[34px] flex items-center gap-1.5 px-3 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-xs sm:text-sm rounded-lg border border-teal-400/50 transition cursor-pointer whitespace-nowrap shrink-0"
          title={isMr ? 'पॅथॉलॉजी रिपोर्ट प्रिंट (F9 / Ctrl+P)' : 'Print Report (F9 / Ctrl+P)'}
        >
          <Printer className="w-3.5 h-3.5 text-white" />
          <span>{isMr ? 'रिपोर्ट प्रिंट' : 'Print Report'}</span>
          <kbd className="hidden lg:inline-block bg-[#0A534E] text-teal-100 px-1 rounded text-[11px] font-mono">
            F9
          </kbd>
        </button>

        {!isHidden('toolbar-receipt') && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onPrintInvoice}
            className="min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 bg-[#1E3F60] hover:bg-[#264F77] text-white font-bold text-xs sm:text-sm rounded-lg border border-[#35618C] transition cursor-pointer whitespace-nowrap shrink-0"
            title={isMr ? 'बिल पावती प्रिंट (F10)' : 'Print Receipt (F10)'}
          >
            <ReceiptIndianRupee className="w-3.5 h-3.5 text-teal-300" />
            <span>{isMr ? 'पावती' : 'Receipt'}</span>
            <kbd className="hidden lg:inline-block bg-[#102438] text-slate-200 px-1 rounded text-[11px] font-mono">
              F10
            </kbd>
          </button>
        )}

        {!isHidden('toolbar-split') && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onToggleSplitView}
            className={`min-h-[34px] flex items-center gap-1.5 px-2.5 py-1 font-bold text-xs sm:text-sm rounded-lg transition cursor-pointer border whitespace-nowrap shrink-0 ${
              isSplitView
                ? 'bg-amber-400 text-[#17324D] border-amber-300 font-extrabold'
                : 'bg-[#1E3F60] hover:bg-[#264F77] text-white border-[#35618C]'
            }`}
            title={isMr ? 'थेट A4 प्रिव्ह्यू स्प्लिट स्क्रीन (F4)' : 'Live A4 Split Preview (F4)'}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {isSplitView ? (isMr ? 'प्रिव्ह्यू बंद' : 'Close Split') : 'A4 Split'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
