import React from 'react';
import { UserCheck, BarChart3, Stethoscope, Layers, X, Plus, Columns2 } from 'lucide-react';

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
  language,
}) => {
  const isMr = language === 'mr';

  return (
    <div className="no-print bg-[#102438] border-b border-[#2B4C6F] px-3 py-1 flex items-center justify-between gap-2 overflow-x-auto select-none scrollbar-none">
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              className={`min-h-[32px] group flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs sm:text-sm font-bold transition cursor-pointer border ${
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
              <span className="truncate max-w-[150px] sm:max-w-[190px]">{tab.title}</span>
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
          className="min-h-[32px] px-2.5 rounded-lg bg-[#17324D] hover:bg-[#1E3F60] text-white transition cursor-pointer border border-[#35618C] shrink-0 flex items-center gap-1 text-xs font-bold"
          title={isMr ? 'नवीन रुग्ण टॅब जोडा (+)' : 'Add Patient Tab (+)'}
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1.5 shrink-0 ml-2">
        <button
          type="button"
          onClick={onToggleSplitView}
          className={`min-h-[32px] flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer border ${
            isSplitView
              ? 'bg-[#0F766E] border-teal-300 text-white'
              : 'bg-[#17324D] border-[#35618C] text-white hover:bg-[#1E3F60]'
          }`}
          title={isMr ? 'ड्युएल / स्प्लिट स्क्रीन मोड' : 'Toggle Dual Split-Screen'}
        >
          <Columns2 className="w-3.5 h-3.5" />
          <span className="hidden md:inline">
            {isSplitView ? (isMr ? 'स्प्लिट चालू' : 'Split ON') : isMr ? 'स्प्लिट' : 'Split'}
          </span>
        </button>
      </div>
    </div>
  );
};
