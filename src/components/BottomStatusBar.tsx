import React from 'react';
import {
  HardDrive,
  CheckCircle2,
  ShieldCheck,
  FileText,
  Calculator,
  Sparkles,
} from 'lucide-react';
import { getStorageMetrics } from '../utils/storage';
import { APP_VERSION } from '../utils/appVersion';

interface BottomStatusBarProps {
  pendingReportsCount: number;
  lastBackupDate?: string;
  lastAutoSaveTime?: string;
  language: 'mr' | 'en';
  onOpenSubWindow: (winType: 'history' | 'doctor' | 'ranges' | 'calculator' | null) => void;
  activeSubWindow: 'history' | 'doctor' | 'ranges' | 'calculator' | null;
  onOpenAiAssistant?: () => void;
  onOpenGovernance?: () => void;
}

export const BottomStatusBar: React.FC<BottomStatusBarProps> = ({
  pendingReportsCount,
  lastBackupDate,
  lastAutoSaveTime,
  language,
  onOpenSubWindow,
  activeSubWindow,
  onOpenAiAssistant,
  onOpenGovernance,
}) => {
  const isMr = language === 'mr';
  const [metrics, setMetrics] = React.useState(() => getStorageMetrics());
  React.useEffect(() => {
    const id = window.setInterval(() => {
      setMetrics(getStorageMetrics());
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <footer
      aria-label={isMr ? 'सॉफ्टवेअर स्थिती पट्टी' : 'Software Status Bar'}
      className="no-print shrink-0 z-30 pl-chrome-bar-deep border-t-2 text-xs px-3 py-1.5 flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex items-center flex-wrap gap-2.5">
        <div
          className="flex items-center gap-1 text-[#0F524C] font-extrabold"
          title={
            isMr
              ? `स्थानिक डेटाबेस: ${metrics.usedKB} KB (${metrics.percentUsed}%)`
              : `Local Storage: ${metrics.usedKB} KB (${metrics.percentUsed}%)`
          }
        >
          <HardDrive className="w-3.5 h-3.5 text-[#0F766E]" />
          <span>{isMr ? `ऑफलाइन (${metrics.percentUsed}%)` : `Offline (${metrics.percentUsed}%)`}</span>
        </div>

        <span className="text-[#64748B] hidden sm:inline">•</span>

        <div className="flex items-center gap-1 text-[#152230] font-bold">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E]" />
          <span>
            {lastAutoSaveTime
              ? isMr
                ? `सेव्हड ${lastAutoSaveTime}`
                : `Saved ${lastAutoSaveTime}`
              : isMr
              ? 'ऑटो-सेव्ह'
              : 'Auto-Save'}
          </span>
        </div>

        <span className="text-[#64748B] hidden md:inline">•</span>

        <div className="hidden md:flex items-center gap-1 text-[#334155] font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E]" />
          <span>{lastBackupDate || (isMr ? 'बॅकअप सज्ज' : 'Backup Ready')}</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => onOpenSubWindow(activeSubWindow === 'history' ? null : 'history')}
          className={`pl-btn-tactile min-h-[32px] flex items-center gap-1.5 px-3 py-0.5 rounded-lg cursor-pointer text-xs font-extrabold border ${
            activeSubWindow === 'history'
              ? 'bg-[#0F766E] text-white border-[#0A4F49]'
              : 'bg-white text-[#152230] hover:bg-[#F1F5F9] border-[#64748B]'
          }`}
        >
          <FileText className={`w-3.5 h-3.5 ${activeSubWindow === 'history' ? 'text-white' : 'text-[#0F766E]'}`} />
          <span>{isMr ? 'इतिहास' : 'History'}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={() => onOpenSubWindow(activeSubWindow === 'calculator' ? null : 'calculator')}
          className={`pl-btn-tactile min-h-[32px] flex items-center gap-1.5 px-3 py-0.5 rounded-lg cursor-pointer text-xs font-extrabold border ${
            activeSubWindow === 'calculator'
              ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
              : 'bg-white text-[#152230] hover:bg-[#F1F5F9] border-[#64748B]'
          }`}
        >
          <Calculator className={`w-3.5 h-3.5 ${activeSubWindow === 'calculator' ? 'text-white' : 'text-[#1D4ED8]'}`} />
          <span>{isMr ? 'कॅल्क्युलेटर' : 'Calculator'}</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        {pendingReportsCount > 0 && (
          <span className="flex items-center px-2.5 py-0.5 rounded-lg bg-[#FEF3C7] text-[#78350F] border border-[#B45309] font-extrabold font-mono text-xs">
            {pendingReportsCount} {isMr ? 'बाकी' : 'pending'}
          </span>
        )}
        {onOpenAiAssistant && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onOpenAiAssistant}
            className="pl-btn-tactile min-h-[30px] flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-white hover:bg-[#F1F5F9] border border-[#64748B] text-[#152230] font-extrabold text-xs cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#B45309]" />
            <span>AI</span>
          </button>
        )}
        {onOpenGovernance && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onOpenGovernance}
            className="pl-btn-tactile min-h-[30px] flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] border border-[#0A4F49] text-white font-extrabold text-xs cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isMr ? 'सुरक्षा' : 'Security'}</span>
          </button>
        )}
        <span className="px-2 py-0.5 rounded-lg bg-white text-[#0F524C] border border-[#0F766E] font-mono font-extrabold text-xs">
          v{APP_VERSION}
        </span>
      </div>
    </footer>
  );
};
