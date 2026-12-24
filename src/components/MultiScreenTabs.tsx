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
  Sparkles,
} from 'lucide-react';
import { APP_VERSION } from '../utils/appVersion';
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
  void experienceMode;
  void onToggleExperienceMode;

  return (
    <div className="no-print pl-chrome-bar-deep border-b-2 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 select-none">
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none min-w-0 flex-1 py-0.5">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`pl-btn-tactile min-h-[32px] group flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer border whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                  : 'bg-white text-[#152230] hover:bg-[#F1F5F9] border-[#64748B]'
              }`}
              title={tab.title}
            >
              {tab.type === 'patient-session' ? (
                <UserCheck className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#0F766E]'}`} />
              ) : tab.moduleId === 'dashboard' ? (
                <BarChart3 className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#1D4ED8]'}`} />
              ) : tab.moduleId === 'doctor-commission' ? (
                <Stethoscope className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#4338CA]'}`} />
              ) : (
                <Layers className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[#B45309]'}`} />
              )}
              <span className="truncate max-w-[130px] sm:max-w-[165px]">{tab.title}</span>
              {tab.isDirty && (
                <span
                  className="px-1 rounded bg-amber-300 text-[#152230] border border-amber-600/40 text-[10px] font-extrabold"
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
                  className={`p-0.5 rounded transition cursor-pointer ${
                    isActive
                      ? 'hover:bg-[#B91C1C] text-teal-100 hover:text-white'
                      : 'hover:bg-[#FEE2E2] text-[#475569] hover:text-[#B91C1C]'
                  }`}
                  title={isMr ? 'स्क्रीन टॅब बंद करा' : 'Close Screen Tab'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={onNewPatientTab}
          className="pl-btn-tactile min-h-[32px] px-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white cursor-pointer border border-[#0A4F49] shrink-0 flex items-center gap-1 text-xs font-extrabold whitespace-nowrap"
          title={isMr ? 'नवीन रुग्ण टॅब जोडा (+)' : 'Add Patient Tab (+)'}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Compact Self-Service Workspace Sizing, Scale & v4.1.9 Badge */}
      <div className="flex items-center flex-wrap gap-2 shrink-0 py-0.5">
        {/* Per-Screen Width Selector */}
        {!isSplitView && (
          <div
            className="flex items-center bg-[#E7ECF2] border border-[#7C8B9E] rounded-lg p-0.5 gap-1"
            title={isMr ? 'या स्क्रीनची रुंदी बदला (Compact / Med / Full)' : 'Set width for this screen'}
          >
            {(
              [
                { id: 'compact', label: isMr ? 'छोटी' : 'Compact', short: 'S' },
                { id: 'medium', label: isMr ? 'मध्यम' : 'Med', short: 'M' },
                { id: 'full', label: isMr ? 'पूर्ण' : 'Full', short: 'L' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeScreenWidth(opt.id)}
                className={`pl-btn-tactile min-h-[26px] px-2 py-0.5 rounded text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0 border ${
                  screenWidth === opt.id
                    ? 'bg-[#0F766E] text-white border-[#0A4F49]'
                    : 'bg-white text-[#152230] border-[#94A3B8] hover:bg-[#F1F5F9]'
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
            className="flex items-center bg-[#E7ECF2] border border-[#7C8B9E] rounded-lg p-0.5 gap-1"
            title={isMr ? 'या स्क्रीनचा आकार / झूम कमी-जास्त करा (75% - 105%)' : 'Adjust scale for this screen (75% - 105%)'}
          >
            <button
              type="button"
              onClick={() => onStepScreenScale(-1)}
              disabled={screenScale <= 75}
              className="pl-btn-tactile min-h-[26px] px-1.5 rounded bg-white text-[#152230] border border-[#94A3B8] hover:bg-[#F1F5F9] disabled:opacity-40 cursor-pointer"
              title={isMr ? 'स्क्रीन लहान करा (-)' : 'Decrease screen scale'}
            >
              <Minus className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onStepScreenScale(0)}
              className="min-h-[26px] px-1.5 rounded text-[11px] font-mono font-extrabold text-[#152230] hover:bg-white tabular-nums cursor-pointer whitespace-nowrap"
              title={isMr ? '१००% वर रिसेट करा' : 'Reset scale to 100%'}
            >
              {screenScale}%
            </button>
            <button
              type="button"
              onClick={() => onStepScreenScale(1)}
              disabled={screenScale >= 105}
              className="pl-btn-tactile min-h-[26px] px-1.5 rounded bg-white text-[#152230] border border-[#94A3B8] hover:bg-[#F1F5F9] disabled:opacity-40 cursor-pointer"
              title={isMr ? 'स्क्रीन मोठी करा (+)' : 'Increase screen scale'}
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Single Active Version Badge */}
        <div
          className="min-h-[28px] flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#E6F4F1] border border-[#0F766E] text-[#0F524C] text-[11px] font-extrabold font-mono whitespace-nowrap shrink-0"
          title={`PathoLab Pro v${APP_VERSION}`}
        >
          <Sparkles className="w-3 h-3 text-[#0F766E] shrink-0" />
          <span>v{APP_VERSION}</span>
        </div>

        {/* Split View Toggle */}
        <button
          type="button"
          onClick={onToggleSplitView}
          className={`pl-btn-tactile min-h-[32px] flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold cursor-pointer border whitespace-nowrap shrink-0 ${
            isSplitView
              ? 'bg-[#FEF3C7] border-[#B45309] text-[#78350F]'
              : 'bg-white border-[#64748B] text-[#152230] hover:bg-[#F1F5F9]'
          }`}
          title={isMr ? 'ड्युएल / स्प्लिट स्क्रीन मोड' : 'Toggle Dual Split-Screen'}
        >
          <Columns2 className={`w-3.5 h-3.5 ${isSplitView ? 'text-[#92400E]' : 'text-[#0F766E]'}`} />
          <span className="hidden lg:inline">
            {isSplitView ? (isMr ? 'स्प्लिट चालू' : 'Split ON') : isMr ? 'स्प्लिट' : 'Split'}
          </span>
        </button>
      </div>
    </div>
  );
};

