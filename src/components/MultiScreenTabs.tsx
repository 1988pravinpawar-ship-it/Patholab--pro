import React from 'react';
import {
  UserCheck,
  BarChart3,
  Stethoscope,
  Layers,
  X,
  Plus,
  Columns2,
  Minus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  ScreenScalePct,
  ScreenWidthPreset,
  WorkspaceExperienceMode,
} from '../utils/workspacePreferences';

export interface WorkspaceTab {
  id: string;
  title: string;
  type: 'patient-session' | 'module';
  moduleId?: string;
  patientId?: string;
  patientName?: string;
  isDirty?: boolean;
}

export type WorkspaceScreenTab = WorkspaceTab;

interface MultiScreenTabsProps {
  tabs: WorkspaceTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewPatientTab: () => void;
  isSplitView: boolean;
  onToggleSplitView: () => void;
  experienceMode: WorkspaceExperienceMode;
  onToggleExperienceMode: (mode: WorkspaceExperienceMode) => void;
  screenWidth: ScreenWidthPreset;
  onChangeScreenWidth: (width: ScreenWidthPreset) => void;
  screenScale: ScreenScalePct;
  onStepScreenScale: (delta: -1 | 1 | 0) => void;
  language: 'mr' | 'en';
}

export const MultiScreenTabs: React.FC<MultiScreenTabsProps> = ({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewPatientTab,
  isSplitView,
  onToggleSplitView,
  experienceMode,
  onToggleExperienceMode,
  screenWidth,
  onChangeScreenWidth,
  screenScale,
  onStepScreenScale,
  language,
}) => {
  const isMr = language === 'mr';
  const isProPilot = experienceMode === 'pro-pilot';

  return (
    <div className="no-print bg-[#102438] border-b border-[#2B4C6F] px-2.5 py-1 flex flex-wrap items-center justify-between gap-1.5 select-none">
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none min-w-0 flex-1">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`min-h-[28px] group flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-bold transition cursor-pointer border whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#0F766E] text-white border-teal-300 shadow-xs'
                  : 'bg-[#17324D] text-slate-200 hover:text-white hover:bg-[#1E3F60] border-[#2B4C6F]'
              }`}
              title={tab.title}
            >
              {tab.type === 'patient-session' ? (
                <UserCheck className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-teal-300'}`} />
              ) : tab.moduleId === 'dashboard' ? (
                <BarChart3 className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-sky-300'}`} />
              ) : tab.moduleId === 'doctor-commission' ? (
                <Stethoscope className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-indigo-300'}`} />
              ) : (
                <Layers className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-amber-300'}`} />
              )}
              <span className="truncate max-w-[120px] sm:max-w-[155px]">{tab.title}</span>
              {tab.isDirty && (
                <span
                  className="px-1 rounded bg-amber-400 text-[#17324D] text-[10px] font-extrabold"
                  title={isMr ? 'अनसेव्हड बदल' : 'Unsaved changes'}
                >
                  •
                </span>
              )}
              {tabs.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.id);
                  }}
                  className="p-0.5 hover:bg-[#B91C1C] rounded text-slate-200 hover:text-white transition"
                  title={isMr ? 'स्क्रीन टॅब बंद करा' : 'Close Screen Tab'}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={onNewPatientTab}
          className="min-h-[28px] px-2 rounded-lg bg-[#17324D] hover:bg-[#1E3F60] text-white transition cursor-pointer border border-[#35618C] shrink-0 flex items-center gap-1 text-xs font-bold whitespace-nowrap"
          title={isMr ? 'नवीन रुग्ण टॅब जोडा (+)' : 'Add Patient Tab (+)'}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Compact Self-Service Workspace Sizing, Scale & Pro v4.1 / Classic v4.0 Switch */}
      <div className="flex items-center flex-wrap gap-1 shrink-0">
        {/* Per-Screen Width Selector */}
        {!isSplitView && (
          <div
            className="flex items-center bg-[#17324D] border border-[#2B4C6F] rounded-lg p-0.5 gap-0.5"
            title={isMr ? 'या स्क्रीनची रुंदी बदला (Compact / Med / Full)' : 'Set width for this screen'}
          >
            {(
              [
                { id: 'compact', label: isMr ? 'छोटी' : 'Compact', short: isMr ? 'S' : 'S' },
                { id: 'medium', label: isMr ? 'मध्यम' : 'Med', short: isMr ? 'M' : 'M' },
                { id: 'full', label: isMr ? 'पूर्ण' : 'Full', short: isMr ? 'L' : 'L' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeScreenWidth(opt.id)}
                className={`min-h-[24px] px-1.5 py-0.5 rounded text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  screenWidth === opt.id
                    ? 'bg-[#0F766E] text-white'
                    : 'text-slate-300 hover:text-white hover:bg-[#1E3F60]'
                }`}
                title={opt.label}
              >
                <span className="hidden md:inline">{opt.label}</span>
                <span className="md:hidden">{opt.short}</span>
              </button>
            ))}
          </div>
        )}

        {/* Per-Screen Scale Stepper */}
        {!isSplitView && (
          <div
            className="flex items-center bg-[#17324D] border border-[#2B4C6F] rounded-lg p-0.5 gap-0.5"
            title={isMr ? 'या स्क्रीनचा आकार / झूम कमी-जास्त करा (75% - 105%)' : 'Adjust scale for this screen (75% - 105%)'}
          >
            <button
              type="button"
              onClick={() => onStepScreenScale(-1)}
              disabled={screenScale <= 75}
              className="min-h-[24px] px-1 rounded text-slate-200 hover:bg-[#1E3F60] disabled:opacity-40 cursor-pointer"
              title={isMr ? 'स्क्रीन लहान करा (-)' : 'Decrease screen scale'}
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onStepScreenScale(0)}
              className="min-h-[24px] px-1 rounded text-[11px] font-mono font-bold text-slate-100 hover:bg-[#1E3F60] tabular-nums cursor-pointer whitespace-nowrap"
              title={isMr ? '१००% वर रिसेट करा' : 'Reset scale to 100%'}
            >
              {screenScale}%
            </button>
            <button
              type="button"
              onClick={() => onStepScreenScale(1)}
              disabled={screenScale >= 105}
              className="min-h-[24px] px-1 rounded text-slate-200 hover:bg-[#1E3F60] disabled:opacity-40 cursor-pointer"
              title={isMr ? 'स्क्रीन मोठी करा (+)' : 'Increase screen scale'}
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* 1-Click Pilot <-> Classic v4.0 Switch */}
        <div
          className="flex items-center bg-[#17324D] border border-[#2B4C6F] rounded-lg p-0.5 gap-0.5"
          title={
            isMr
              ? 'प्रायोगिक Pro v4.1 व मूळ Classic v4.0 मध्ये कधीही स्विच करा (डेटा सुरक्षित)'
              : 'Switch anytime between Pro v4.1 Pilot and Classic v4.0 (Zero data loss)'
          }
        >
          <button
            type="button"
            onClick={() => onToggleExperienceMode('pro-pilot')}
            className={`min-h-[24px] flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
              isProPilot
                ? 'bg-[#0F766E] text-white'
                : 'text-slate-300 hover:text-white hover:bg-[#1E3F60]'
            }`}
          >
            <Sparkles className="w-3 h-3 text-teal-200 shrink-0" />
            <span>Pro v4.1</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleExperienceMode('classic')}
            className={`min-h-[24px] flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              !isProPilot
                ? 'bg-amber-500 text-[#102438]'
                : 'text-slate-300 hover:text-white hover:bg-[#1E3F60]'
            }`}
          >
            <RotateCcw className="w-3 h-3 shrink-0" />
            <span>Classic v4.0</span>
          </button>
        </div>

        {/* Split View Toggle */}
        <button
          type="button"
          onClick={onToggleSplitView}
          className={`min-h-[28px] flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-bold transition cursor-pointer border whitespace-nowrap shrink-0 ${
            isSplitView
              ? 'bg-[#0F766E] border-teal-300 text-white'
              : 'bg-[#17324D] border-[#35618C] text-white hover:bg-[#1E3F60]'
          }`}
          title={isMr ? 'ड्युएल / स्प्लिट स्क्रीन मोड' : 'Toggle Dual Split-Screen'}
        >
          <Columns2 className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">
            {isSplitView ? (isMr ? 'स्प्लिट' : 'Split') : isMr ? 'स्प्लिट' : 'Split'}
          </span>
        </button>
      </div>
    </div>
  );
};

