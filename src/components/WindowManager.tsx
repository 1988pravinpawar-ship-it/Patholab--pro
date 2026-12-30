import React, { useState } from 'react';
import {
  X,
  Minus,
  Maximize2,
  Search,
  Calculator,
  Activity,
} from 'lucide-react';
import { PatientLabReport, TestParameter, DoctorProfile } from '../types/pathology';
import { CalculatorPanel } from './CalculatorPanel';

export type SubWindowType = 'history' | 'doctor' | 'ranges' | 'calculator' | null;

interface WindowManagerProps {
  activeWindow: SubWindowType;
  onClose: () => void;
  savedReports: PatientLabReport[];
  testMasters: TestParameter[];
  doctorProfiles: DoctorProfile[];
  language: 'mr' | 'en';
  onSelectPatient?: (report: PatientLabReport) => void;
  onEditPatient?: (report: PatientLabReport) => void;
}

export const WindowManager: React.FC<WindowManagerProps> = ({
  activeWindow,
  onClose,
  savedReports,
  language,
  onSelectPatient,
  onEditPatient,
}) => {
  const isMr = language === 'mr';
  const [isMinimized, setIsMinimized] = useState(false);
  const [dockMode, setDockMode] = useState<'float' | 'docked'>('float');
  const [historySearch, setHistorySearch] = useState('');

  React.useEffect(() => {
    if (activeWindow) {
      setIsMinimized(false);
    }
  }, [activeWindow]);

  if (!activeWindow) return null;

  // Completely independent windows — History NEVER shows Calculator button; Calculator NEVER shows History button
  const isCalculatorWindow = activeWindow === 'calculator';

  const filteredReports = savedReports
    .filter((r) => {
      if (!historySearch.trim()) return true;
      const q = historySearch.toLowerCase();
      return (
        r.patient.fullName.toLowerCase().includes(q) ||
        r.patient.patientId.toLowerCase().includes(q) ||
        r.patient.contact.includes(q)
      );
    })
    .slice(0, 20);

  return (
    <aside
      aria-label={
        isCalculatorWindow
          ? isMr
            ? 'स्वतंत्र कॅल्क्युलेटर विंडो'
            : 'Calculator Window'
          : isMr
          ? 'स्वतंत्र रुग्ण इतिहास विंडो'
          : 'Patient History Window'
      }
      className={`fixed z-50 transition-all duration-200 shadow-2xl border-2 border-[#64748B] overflow-hidden text-[#152230] ${
        isCalculatorWindow ? 'bg-[#F1F5F9]' : 'bg-[#F2F6F5]'
      } ${
        isMinimized
          ? 'bottom-11 right-3 w-72 h-11 rounded-xl'
          : dockMode === 'docked'
          ? 'top-14 right-0 bottom-10 w-[92vw] sm:w-[410px] rounded-l-2xl border-r-0 flex flex-col'
          : 'bottom-12 right-3 sm:right-5 w-[94vw] sm:w-[430px] max-h-[84vh] rounded-2xl flex flex-col'
      }`}
    >
      {/* Title Bar */}
      <div
        className={`px-3 py-1.5 flex items-center justify-between border-b-2 select-none shrink-0 ${
          isCalculatorWindow
            ? 'bg-[#D6E0EC] border-[#7B92AE]'
            : 'bg-[#D8EAE5] border-[#6FA399]'
        }`}
      >
        <div className="flex items-center gap-1.5 overflow-hidden">
          {isCalculatorWindow ? (
            <Calculator className="w-4 h-4 text-[#1D4ED8] shrink-0" />
          ) : (
            <Activity className="w-4 h-4 text-[#0F766E] shrink-0" />
          )}
          <span className="font-black text-xs sm:text-sm text-[#152230] truncate">
            {isCalculatorWindow
              ? isMr
                ? 'कॅल्क्युलेटर (Casio व लॅब)'
                : 'Calculator (Casio & Lab)'
              : isMr
              ? 'रुग्ण इतिहास (झटपट शोध)'
              : 'Quick Patient History'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setDockMode(dockMode === 'docked' ? 'float' : 'docked')}
            className={`pl-btn-tactile px-2 py-0.5 rounded-md text-xs font-bold border cursor-pointer ${
              dockMode === 'docked'
                ? 'bg-[#1D4ED8] text-white border-[#1E3A8A]'
                : 'bg-white text-[#152230] border-[#64748B] hover:bg-[#F1F5F9]'
            }`}
            title={dockMode === 'docked' ? (isMr ? 'फ्लोटिंग मोड' : 'Float Mode') : isMr ? 'उजवीकडे डॉक करा' : 'Dock Right'}
          >
            {isMr ? 'डॉक' : 'Pin'}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setIsMinimized(!isMinimized)}
            className="pl-btn-tactile p-1 bg-white hover:bg-[#F1F5F9] border border-[#64748B] rounded-md text-[#152230] cursor-pointer"
            title={isMinimized ? 'Expand' : 'Minimize'}
          >
            {isMinimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={onClose}
            className="pl-btn-tactile p-1 bg-white hover:bg-red-50 border border-[#DC2626]/70 rounded-md text-[#991B1B] cursor-pointer"
            title={isMr ? 'विंडो बंद करा' : 'Close'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Independent Main Content (NO cross-switching tabs inside either window) */}
      {!isMinimized && (
        <div className="p-2.5 overflow-y-auto flex-1 text-xs">
          {!isCalculatorWindow ? (
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#64748B]" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder={isMr ? 'नाव, मोबाईल किंवा रुग्ण आयडी शोधा...' : 'Search name, mobile, ID...'}
                  className="w-full min-h-[36px] pl-8 pr-2.5 py-1.5 bg-white border border-[#6FA399] rounded-lg text-xs font-bold text-[#152230] placeholder:text-[#64748B] focus:outline-hidden focus:ring-2 focus:ring-[#0F766E]/40"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5 max-h-[64vh] overflow-y-auto pr-0.5">
                {filteredReports.length === 0 ? (
                  <p className="text-center py-6 text-[#64748B] font-semibold text-xs">
                    {isMr ? 'कोणतेही रुग्ण सापडले नाहीत.' : 'No records found.'}
                  </p>
                ) : (
                  filteredReports.map((r) => (
                    <div
                      key={r.id}
                      className="p-2.5 bg-white hover:bg-[#E6F4F1] rounded-xl border border-[#B2CEC8] flex items-center justify-between gap-2 transition"
                    >
                      <div className="min-w-0">
                        <div className="font-extrabold text-[#152230] text-xs truncate">
                          {r.patient.fullName}{' '}
                          <span className="text-[10px] text-[#0F766E] font-mono">
                            ({r.patient.gender}, {r.patient.age})
                          </span>
                        </div>
                        <div className="text-[11px] text-[#475569] font-semibold">
                          PID: <span className="text-[#152230] font-mono font-bold">{r.patient.patientId}</span> • {r.patient.reportDate} • {r.results.length} {isMr ? 'टेस्ट' : 'Tests'}
                        </div>
                      </div>

                      {(onEditPatient || onSelectPatient) && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {onEditPatient && (
                            <button
                              type="button"
                              onClick={() => onEditPatient(r)}
                              title={isMr ? 'हाच ID ठेवून एडिट करा' : 'Edit keeping same Patient ID'}
                              className="pl-btn-tactile min-h-[32px] px-2.5 py-1 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] border border-[#F59E0B] rounded-lg font-extrabold text-xs cursor-pointer"
                            >
                              {isMr ? 'एडिट' : 'Edit'}
                            </button>
                          )}
                          {onSelectPatient && (
                            <button
                              type="button"
                              onClick={() => onSelectPatient(r)}
                              title={isMr ? 'रिपोर्ट पहा व प्रिंट करा' : 'View and print report'}
                              className="pl-btn-tactile min-h-[32px] px-3 py-1 bg-[#0F766E] hover:bg-[#0D625B] text-white border border-[#0A4F49] rounded-lg font-extrabold text-xs cursor-pointer"
                            >
                              {isMr ? 'पहा' : 'View'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <CalculatorPanel language={language} />
          )}
        </div>
      )}
    </aside>
  );
};
