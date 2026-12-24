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
    <div className="pl-chrome-bar rounded-xl border-2 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
      <div className="flex items-center gap-2 min-w-0">
        <div className="text-xs sm:text-sm flex items-center gap-1.5 min-w-0">
          <span className="text-[#334155] font-bold whitespace-nowrap">
            {isMr ? 'रुग्ण:' : 'Patient:'}
          </span>
          <strong className="text-[#152230] font-extrabold truncate max-w-[200px]">
            {patientName && patientName.trim() ? patientName : isMr ? 'नवीन रुग्ण' : 'New Patient'}
          </strong>
          {resultsCount > 0 && (
            <span className="text-[#334155] font-semibold whitespace-nowrap tabular-nums">
              · {resultsCount} {isMr ? 'चाचण्या' : 'tests'} ·{' '}
              <strong className="text-[#0F524C] font-mono font-extrabold">₹{netPayable}</strong>
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center flex-wrap gap-2 shrink-0 py-0.5">
        {!isHidden('toolbar-new-patient') && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onNewPatient}
            className="pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-[#F1F5F9] text-[#152230] font-extrabold text-xs sm:text-sm rounded-lg border border-[#64748B] cursor-pointer whitespace-nowrap shrink-0"
            title={isMr ? 'नवीन रुग्ण नोंदणी (F3 / Ctrl+N)' : 'New Patient (F3 / Ctrl+N)'}
          >
            <UserPlus className="w-4 h-4 text-[#0F766E]" />
            <span>{isMr ? 'नवीन रुग्ण' : 'New'}</span>
            <kbd className="hidden lg:inline-block bg-[#E2E8F0] text-[#152230] border border-[#94A3B8] px-1 rounded text-[10px] font-mono">
              F3
            </kbd>
          </button>
        )}

        <button
          id="fast-save-button"
          type="button"
          tabIndex={-1}
          onClick={onSave}
          className="pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-3.5 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white font-extrabold text-xs sm:text-sm rounded-lg border border-[#0A4F49] cursor-pointer whitespace-nowrap shrink-0"
          title={isMr ? 'रिपोर्ट सेव्ह करा (F2 / Ctrl+S)' : 'Save Report (F2 / Ctrl+S)'}
        >
          <Save className="w-4 h-4 text-white" />
          <span>{isMr ? 'सेव्ह' : 'Save'}</span>
          <kbd className="hidden lg:inline-block bg-[#0A4F49] text-teal-100 px-1 rounded text-[10px] font-mono">
            F2
          </kbd>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={onPrintReport}
          className="pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-3.5 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white font-extrabold text-xs sm:text-sm rounded-lg border border-[#0A4F49] cursor-pointer whitespace-nowrap shrink-0"
          title={isMr ? 'पॅथॉलॉजी रिपोर्ट प्रिंट (F9 / Ctrl+P)' : 'Print Report (F9 / Ctrl+P)'}
        >
          <Printer className="w-4 h-4 text-white" />
          <span>{isMr ? 'रिपोर्ट प्रिंट' : 'Print Report'}</span>
          <kbd className="hidden lg:inline-block bg-[#0A4F49] text-teal-100 px-1 rounded text-[10px] font-mono">
            F9
          </kbd>
        </button>

        {!isHidden('toolbar-receipt') && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onPrintInvoice}
            className="pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-3 py-1 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-extrabold text-xs sm:text-sm rounded-lg border border-[#1E3A8A] cursor-pointer whitespace-nowrap shrink-0"
            title={isMr ? 'बिल पावती प्रिंट (F10)' : 'Print Receipt (F10)'}
          >
            <ReceiptIndianRupee className="w-4 h-4 text-blue-100" />
            <span>{isMr ? 'पावती' : 'Receipt'}</span>
            <kbd className="hidden lg:inline-block bg-[#1E3A8A] text-blue-100 px-1 rounded text-[10px] font-mono">
              F10
            </kbd>
          </button>
        )}

        {!isHidden('toolbar-split') && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onToggleSplitView}
            className={`pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-3 py-1 font-extrabold text-xs sm:text-sm rounded-lg cursor-pointer border whitespace-nowrap shrink-0 ${
              isSplitView
                ? 'bg-[#FEF3C7] text-[#78350F] border-[#B45309]'
                : 'bg-white hover:bg-[#F1F5F9] text-[#152230] border-[#64748B]'
            }`}
            title={isMr ? 'थेट A4 प्रिव्ह्यू स्प्लिट स्क्रीन (F4)' : 'Live A4 Split Preview (F4)'}
          >
            <Columns2 className={`w-4 h-4 ${isSplitView ? 'text-[#92400E]' : 'text-[#0F766E]'}`} />
            <span className="hidden md:inline">
              {isSplitView ? (isMr ? 'प्रिव्ह्यू बंद' : 'Close Split') : 'A4 Split'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
