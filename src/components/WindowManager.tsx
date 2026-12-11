import React, { useState } from 'react';
import { 
  X, 
  Minus, 
  Maximize2, 
  Search, 
  Stethoscope, 
  FileText, 
  Calculator, 
  Activity, 
  CheckCircle2, 
  ExternalLink,
  Layers,
  ArrowRight,
  Sparkles,
  AlertTriangle
} from 'lucide-react';
import { PatientLabReport, TestParameter, DoctorProfile } from '../types/pathology';

export type SubWindowType = 'history' | 'doctor' | 'ranges' | 'calculator' | null;

interface WindowManagerProps {
  activeWindow: SubWindowType;
  onClose: () => void;
  savedReports: PatientLabReport[];
  testMasters: TestParameter[];
  doctorProfiles: DoctorProfile[];
  language: 'mr' | 'en';
  onSelectPatient?: (report: PatientLabReport) => void;
}

export const WindowManager: React.FC<WindowManagerProps> = ({
  activeWindow,
  onClose,
  savedReports,
  testMasters,
  doctorProfiles,
  language,
  onSelectPatient,
}) => {
  const isMr = language === 'mr';
  const [isMinimized, setIsMinimized] = useState(false);
  const [dockMode, setDockMode] = useState<'float' | 'docked'>('float');
  const [currentTool, setCurrentTool] = useState<'history' | 'doctor' | 'ranges' | 'calculator'>('history');

  React.useEffect(() => {
    if (activeWindow) {
      setCurrentTool(activeWindow);
      setIsMinimized(false);
    }
  }, [activeWindow]);
  
  // History Window Search
  const [historySearch, setHistorySearch] = useState('');
  
  // Doctor Window Search & Selected Doctor
  const [docSearch, setDocSearch] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<DoctorProfile | null>(null);

  // Range Window Search
  const [rangeSearch, setRangeSearch] = useState('');

  // Medical Calculator State
  const [calcType, setCalcType] = useState<'glucose' | 'egfr' | 'bmi' | 'bilirubin'>('glucose');
  // Glucose mg/dL to mmol/L
  const [glucoseMgDl, setGlucoseMgDl] = useState<string>('100');
  // BMI
  const [weightKg, setWeightKg] = useState<string>('70');
  const [heightCm, setHeightCm] = useState<string>('170');
  // eGFR (MDRD simple)
  const [scr, setScr] = useState<string>('1.0');
  const [age, setAge] = useState<string>('45');
  const [gender, setGender] = useState<'Male' | 'Female'>('Male');

  if (!activeWindow) return null;

  // Filtered reports for history
  const filteredReports = savedReports.filter((r) => {
    if (!historySearch.trim()) return true;
    const q = historySearch.toLowerCase();
    return (
      r.patient.fullName.toLowerCase().includes(q) ||
      r.patient.patientId.toLowerCase().includes(q) ||
      r.patient.contact.includes(q)
    );
  }).slice(0, 10);

  // Filtered doctors
  const filteredDoctors = doctorProfiles.filter((d) => {
    if (!docSearch.trim()) return true;
    const q = docSearch.toLowerCase();
    return d.name.toLowerCase().includes(q) || (d.clinicName || '').toLowerCase().includes(q);
  });

  // Filtered ranges
  const filteredRanges = testMasters.filter((t) => {
    if (!rangeSearch.trim()) return true;
    const q = rangeSearch.toLowerCase();
    return t.name.toLowerCase().includes(q) || t.marathiName.toLowerCase().includes(q) || t.category.toLowerCase().includes(q);
  }).slice(0, 15);

  // Calculations
  const glucoseMmol = (parseFloat(glucoseMgDl) || 0) / 18.0182;
  const bmiVal = ((parseFloat(weightKg) || 0) / Math.pow((parseFloat(heightCm) || 1) / 100, 2)).toFixed(1);
  const egfrVal = (175 * Math.pow(parseFloat(scr) || 1, -1.154) * Math.pow(parseFloat(age) || 1, -0.203) * (gender === 'Female' ? 0.742 : 1)).toFixed(0);

  return (
    <aside 
      aria-label={isMr ? 'फ्लोटिंग सहाय्यक विंडो' : 'Floating Utility Sub-Window'}
      className={`fixed z-50 transition-all duration-200 shadow-2xl border border-sky-500/40 bg-slate-900/98 backdrop-blur-md text-white overflow-hidden ${
        isMinimized 
          ? 'bottom-8 right-4 w-72 h-11 rounded-xl' 
          : dockMode === 'docked'
          ? 'top-14 right-0 bottom-8 w-80 sm:w-96 rounded-l-2xl border-r-0 flex flex-col'
          : 'bottom-9 right-6 w-96 sm:w-[480px] max-h-[82vh] rounded-2xl flex flex-col'
      }`}
    >
      {/* Title Bar (Always visible) */}
      <div className="bg-gradient-to-r from-sky-900 via-indigo-900 to-slate-950 px-3 py-1.5 flex items-center justify-between border-b border-sky-600/40 select-none">
        <div className="flex items-center gap-1.5 overflow-hidden">
          <span className="font-black text-xs text-white uppercase tracking-wider font-['Mukta'] truncate">
            {isMr ? 'दुय्यम सहाय्यक विंडो' : 'Sub-Window Manager'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          {/* Dock / Float Toggle */}
          <button
            type="button"
            onClick={() => setDockMode(dockMode === 'docked' ? 'float' : 'docked')}
            className={`p-1 rounded text-xs transition cursor-pointer ${
              dockMode === 'docked' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
            title={dockMode === 'docked' ? (isMr ? 'फ्लोटिंग मोड' : 'Float Mode') : (isMr ? 'उजवीकडे डॉक करा' : 'Dock Right')}
          >
            📌
          </button>
          <button
            type="button"
            onClick={() => setIsMinimized(!isMinimized)}
            className="p-1 hover:bg-white/10 rounded text-slate-300 hover:text-white transition cursor-pointer"
            title={isMinimized ? 'Expand' : 'Minimize'}
          >
            {isMinimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-rose-600 rounded text-slate-300 hover:text-white transition cursor-pointer"
            title="Close Sub-Window"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Internal Sub-Window Switcher Tabs */}
      {!isMinimized && (
        <div className="bg-slate-950 px-2 py-1 border-b border-slate-800 flex items-center gap-1 overflow-x-auto text-[11px] font-bold">
          <button
            type="button"
            onClick={() => setCurrentTool('history')}
            className={`px-2 py-0.5 rounded transition cursor-pointer flex items-center gap-1 ${
              currentTool === 'history' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Activity className="w-3 h-3 text-emerald-300" />
            <span>{isMr ? 'इतिहास' : 'History'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentTool('doctor')}
            className={`px-2 py-0.5 rounded transition cursor-pointer flex items-center gap-1 ${
              currentTool === 'doctor' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Stethoscope className="w-3 h-3 text-indigo-300" />
            <span>{isMr ? 'डॉक्टर' : 'Doctor'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentTool('ranges')}
            className={`px-2 py-0.5 rounded transition cursor-pointer flex items-center gap-1 ${
              currentTool === 'ranges' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <FileText className="w-3 h-3 text-amber-300" />
            <span>{isMr ? 'नॉर्मल रेंज' : 'Ranges'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCurrentTool('calculator')}
            className={`px-2 py-0.5 rounded transition cursor-pointer flex items-center gap-1 ${
              currentTool === 'calculator' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-800'
            }`}
          >
            <Calculator className="w-3 h-3 text-sky-300" />
            <span>{isMr ? 'कॅल्क्युलेटर' : 'Calculator'}</span>
          </button>
        </div>
      )}

      {/* Main Content (when not minimized) */}
      {!isMinimized && (
        <div className="p-3 overflow-y-auto flex-1 space-y-3 text-xs text-slate-200 scrollbar-thin">
          {/* WINDOW 1: PATIENT HISTORY */}
          {currentTool === 'history' && (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder={isMr ? "नाव, मोबाईल किंवा रुग्ण आयडी शोधा..." : "Search name, mobile, ID..."}
                  className="w-full pl-8 pr-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-hidden focus:ring-1 focus:ring-sky-500"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5 max-h-80 overflow-y-auto">
                {filteredReports.length === 0 ? (
                  <p className="text-center py-4 text-slate-400 text-xs">{isMr ? 'कोणतेही रुग्ण सापडले नाहीत.' : 'No records found.'}</p>
                ) : (
                  filteredReports.map((r) => (
                    <div
                      key={r.id}
                      className="p-2 bg-slate-800/80 hover:bg-slate-700/80 rounded-lg border border-slate-700/60 flex items-center justify-between gap-2 transition"
                    >
                      <div>
                        <div className="font-bold text-white text-xs">
                          {r.patient.fullName} <span className="text-[10px] text-sky-300 font-mono">({r.patient.gender}, {r.patient.age})</span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          ID: <span className="text-white font-mono">{r.patient.patientId}</span> • {r.patient.reportDate} • {r.results.length} Tests
                        </div>
                      </div>

                      {onSelectPatient && (
                        <button
                          type="button"
                          onClick={() => onSelectPatient(r)}
                          className="px-2 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded font-bold text-[10px] transition cursor-pointer"
                        >
                          {isMr ? 'पहा' : 'View'}
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* WINDOW 2: DOCTOR INFO & COMMISSION */}
          {currentTool === 'doctor' && (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder={isMr ? "डॉक्टरांचे नाव किंवा हॉस्पिटल शोधा..." : "Search doctor or clinic..."}
                  className="w-full pl-8 pr-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-hidden focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {filteredDoctors.map((doc) => (
                  <div
                    key={doc.id}
                    onClick={() => setSelectedDoc(doc)}
                    className={`p-2 rounded-lg border cursor-pointer transition flex items-center justify-between ${
                      selectedDoc?.id === doc.id 
                        ? 'bg-indigo-900/60 border-indigo-400 text-white' 
                        : 'bg-slate-800/80 border-slate-700/60 hover:bg-slate-700/70'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs">{doc.name}</div>
                      <div className="text-[10px] text-slate-400">{doc.clinicName || 'Clinic'} • {doc.mobile || 'No mobile'}</div>
                    </div>
                    <div className="text-right">
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold text-[11px] border border-emerald-500/30">
                        {doc.commissionPercentage ?? 0}% Comm
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {selectedDoc && (
                <div className="p-2.5 bg-slate-800 rounded-xl border border-indigo-500/40 text-[11px] space-y-1 animate-in fade-in">
                  <div className="font-bold text-indigo-300 flex items-center justify-between">
                    <span>{selectedDoc.name}</span>
                    <span className="font-mono text-emerald-300">{selectedDoc.commissionPercentage}% Commission</span>
                  </div>
                  <div className="text-slate-400">विशेषज्ञता: {selectedDoc.specialty || 'General Practitioner'}</div>
                  <div className="text-slate-400">मोबाईल: {selectedDoc.mobile || 'नाही'}</div>
                  <div className="text-[10px] text-amber-300 mt-1">
                    * टीप: बाहेरील लॅबकडे पाठवलेल्या चाचण्यांचा खर्च आधी वजा करून उर्वरित रकमेवर कमिशन लागू होते.
                  </div>
                </div>
              )}
            </div>
          )}

          {/* WINDOW 3: REFERENCE RANGES & CRITICAL VALUES */}
          {currentTool === 'ranges' && (
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={rangeSearch}
                  onChange={(e) => setRangeSearch(e.target.value)}
                  placeholder={isMr ? "चाचणीचे नाव शोधा (उदा. Hb, WBC, TSH)..." : "Search test name..."}
                  className="w-full pl-8 pr-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-hidden focus:ring-1 focus:ring-sky-500"
                />
              </div>

              <div className="space-y-1.5 max-h-80 overflow-y-auto">
                {filteredRanges.map((t) => (
                  <div key={t.id} className="p-2 bg-slate-800/80 rounded-lg border border-slate-700/60 space-y-1">
                    <div className="flex items-center justify-between font-bold text-xs text-white">
                      <span>{t.name}</span>
                      <span className="text-[10px] text-sky-400 font-normal">{t.unit}</span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-emerald-400">
                      <span>सामान्य मर्यादा (Normal):</span>
                      <strong className="font-mono">{t.normalRange}</strong>
                    </div>
                    {(t.criticalLow !== undefined || t.criticalHigh !== undefined) && (
                      <div className="flex items-center gap-1 text-[10px] text-rose-300 font-semibold bg-rose-950/40 px-1.5 py-0.5 rounded border border-rose-800/50">
                        <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                        <span>
                          क्रिटिकल धोक्याची पातळी: {t.criticalLow ? `< ${t.criticalLow}` : ''} {t.criticalHigh ? `> ${t.criticalHigh}` : ''}
                        </span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* WINDOW 4: CLINICAL MEDICAL CALCULATOR */}
          {currentTool === 'calculator' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-1 bg-slate-800 p-1 rounded-lg text-center font-bold text-[11px]">
                <button
                  type="button"
                  onClick={() => setCalcType('glucose')}
                  className={`py-1 rounded transition cursor-pointer ${calcType === 'glucose' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  Glucose
                </button>
                <button
                  type="button"
                  onClick={() => setCalcType('bmi')}
                  className={`py-1 rounded transition cursor-pointer ${calcType === 'bmi' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  BMI
                </button>
                <button
                  type="button"
                  onClick={() => setCalcType('egfr')}
                  className={`py-1 rounded transition cursor-pointer ${calcType === 'egfr' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'}`}
                >
                  eGFR
                </button>
              </div>

              {calcType === 'glucose' && (
                <div className="p-3 bg-slate-800/90 rounded-xl space-y-2 border border-slate-700">
                  <div className="text-xs font-bold text-sky-300">Glucose Unit Conversion</div>
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-slate-400">mg/dL:</label>
                    <input
                      type="number"
                      value={glucoseMgDl}
                      onChange={(e) => setGlucoseMgDl(e.target.value)}
                      className="w-24 px-2 py-1 bg-slate-900 border border-slate-600 rounded text-xs text-white font-mono"
                    />
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg text-emerald-400 font-mono font-bold text-sm">
                    = {glucoseMmol.toFixed(2)} mmol/L
                  </div>
                  <div className="text-[10px] text-slate-400">नियम: mg/dL ÷ 18.0182 = mmol/L</div>
                </div>
              )}

              {calcType === 'bmi' && (
                <div className="p-3 bg-slate-800/90 rounded-xl space-y-2 border border-slate-700">
                  <div className="text-xs font-bold text-sky-300">Body Mass Index (BMI)</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-400">वजन (kg):</label>
                      <input
                        type="number"
                        value={weightKg}
                        onChange={(e) => setWeightKg(e.target.value)}
                        className="w-full px-2 py-1 bg-slate-900 border border-slate-600 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400">उंची (cm):</label>
                      <input
                        type="number"
                        value={heightCm}
                        onChange={(e) => setHeightCm(e.target.value)}
                        className="w-full px-2 py-1 bg-slate-900 border border-slate-600 rounded text-xs text-white font-mono"
                      />
                    </div>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg text-emerald-400 font-mono font-bold text-sm">
                    BMI = {bmiVal} kg/m²
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {parseFloat(bmiVal) < 18.5 ? 'कमी वजन (Underweight)' : parseFloat(bmiVal) < 25 ? 'सामान्य (Normal)' : 'जास्त वजन (Overweight)'}
                  </div>
                </div>
              )}

              {calcType === 'egfr' && (
                <div className="p-3 bg-slate-800/90 rounded-xl space-y-2 border border-slate-700">
                  <div className="text-xs font-bold text-sky-300">Estimated GFR (MDRD Study)</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <label className="text-[10px] text-slate-400">Creatinine:</label>
                      <input
                        type="number"
                        step="0.1"
                        value={scr}
                        onChange={(e) => setScr(e.target.value)}
                        className="w-full px-2 py-1 bg-slate-900 border border-slate-600 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400">वय (Age):</label>
                      <input
                        type="number"
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                        className="w-full px-2 py-1 bg-slate-900 border border-slate-600 rounded text-xs text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400">लिंग:</label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value as any)}
                        className="w-full px-1.5 py-1 bg-slate-900 border border-slate-600 rounded text-xs text-white"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                      </select>
                    </div>
                  </div>
                  <div className="p-2 bg-slate-900 rounded-lg text-emerald-400 font-mono font-bold text-sm">
                    eGFR = {egfrVal} mL/min/1.73m²
                  </div>
                  <div className="text-[10px] text-slate-400">&gt; 90: सामान्य, 60-89: सौम्य घट, &lt; 60: तीव्र घट</div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
