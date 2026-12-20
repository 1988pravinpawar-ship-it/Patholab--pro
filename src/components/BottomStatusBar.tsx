import React from 'react';
import {
  HardDrive,
  CheckCircle2,
  ShieldCheck,
  FileText,
  Stethoscope,
  TestTube2,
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
      className="no-print shrink-0 z-30 bg-[#102438] text-slate-100 border-t border-[#2B4C6F] text-xs px-3 py-1 flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex items-center flex-wrap gap-2.5">
        <div
          className="flex items-center gap-1 text-emerald-300 font-semibold"
          title={
            isMr
              ? `स्थानिक डेटाबेस: ${metrics.usedKB} KB (${metrics.percentUsed}%)`
              : `Local Storage: ${metrics.usedKB} KB (${metrics.percentUsed}%)`
          }
        >
          <HardDrive className="w-3.5 h-3.5 text-emerald-300" />
          <span>{isMr ? `ऑफलाइन (${metrics.percentUsed}%)` : `Offline (${metrics.percentUsed}%)`}</span>
        </div>

        <span className="text-slate-500 hidden sm:inline">•</span>

        <div className="flex items-center gap-1 text-teal-200 font-semibold">
          <CheckCircle2 className="w-3.5 h-3.5 text-teal-300" />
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

        <span className="text-slate-500 hidden md:inline">•</span>

        <div className="hidden md:flex items-center gap-1 text-slate-300">
          <ShieldCheck className="w-3.5 h-3.5 text-teal-300" />
          <span>{lastBackupDate || (isMr ? 'बॅकअप सज्ज' : 'Backup Ready')}</span>
        </div>
      </div>

      <div className="hidden lg:flex items-center gap-1">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => onOpenSubWindow(activeSubWindow === 'history' ? null : 'history')}
          className={`min-h-[26px] flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer text-xs font-bold ${
            activeSubWindow === 'history'
              ? 'bg-[#0F766E] text-white'
              : 'bg-[#17324D] text-slate-200 hover:bg-[#1E3F60] border border-[#2B4C6F]'
          }`}
        >
          <FileText className="w-3 h-3 text-emerald-300" />
          <span>{isMr ? 'इतिहास' : 'History'}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={() => onOpenSubWindow(activeSubWindow === 'doctor' ? null : 'doctor')}
          className={`min-h-[26px] flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer text-xs font-bold ${
            activeSubWindow === 'doctor'
              ? 'bg-[#0F766E] text-white'
              : 'bg-[#17324D] text-slate-200 hover:bg-[#1E3F60] border border-[#2B4C6F]'
          }`}
        >
          <Stethoscope className="w-3 h-3 text-sky-300" />
          <span>{isMr ? 'डॉक्टर' : 'Doctor'}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={() => onOpenSubWindow(activeSubWindow === 'ranges' ? null : 'ranges')}
          className={`min-h-[26px] flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer text-xs font-bold ${
            activeSubWindow === 'ranges'
              ? 'bg-[#0F766E] text-white'
              : 'bg-[#17324D] text-slate-200 hover:bg-[#1E3F60] border border-[#2B4C6F]'
          }`}
        >
          <TestTube2 className="w-3 h-3 text-amber-300" />
          <span>{isMr ? 'रेंज' : 'Ranges'}</span>
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={() => onOpenSubWindow(activeSubWindow === 'calculator' ? null : 'calculator')}
          className={`min-h-[26px] flex items-center gap-1 px-2 py-0.5 rounded transition cursor-pointer text-xs font-bold ${
            activeSubWindow === 'calculator'
              ? 'bg-[#0F766E] text-white'
              : 'bg-[#17324D] text-slate-200 hover:bg-[#1E3F60] border border-[#2B4C6F]'
          }`}
        >
          <Calculator className="w-3 h-3 text-teal-300" />
          <span>{isMr ? 'कॅल्क्युलेटर' : 'Calc'}</span>
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        {pendingReportsCount > 0 && (
          <span className="flex items-center px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B] font-bold font-mono text-xs">
            {pendingReportsCount} {isMr ? 'बाकी' : 'pending'}
          </span>
        )}
        {onOpenAiAssistant && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onOpenAiAssistant}
            className="min-h-[26px] flex items-center gap-1 px-2 py-0.5 rounded bg-[#1E3F60] hover:bg-[#264F77] border border-[#35618C] text-white font-bold text-xs transition cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-amber-300" />
            <span>AI</span>
          </button>
        )}
        {onOpenGovernance && (
          <button
            type="button"
            tabIndex={-1}
            onClick={onOpenGovernance}
            className="min-h-[26px] flex items-center gap-1 px-2 py-0.5 rounded bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-xs transition cursor-pointer"
          >
            <ShieldCheck className="w-3 h-3" />
            <span className="hidden sm:inline">{isMr ? 'सुरक्षा' : 'Security'}</span>
          </button>
        )}
        <span className="px-2 py-0.5 rounded bg-[#17324D] text-teal-200 border border-[#2B4C6F] font-mono font-bold text-xs">
          v{APP_VERSION}
        </span>
      </div>
    </footer>
  );
};
