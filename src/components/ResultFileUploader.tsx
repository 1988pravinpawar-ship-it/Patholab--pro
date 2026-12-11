import React, { useState } from 'react';
import { parseMachineResultFile, ParsedResultItem } from '../utils/fileParser';
import { TestResultValue } from '../types/pathology';
import { 
  Upload, 
  FileText, 
  Cpu, 
  CheckCircle2, 
  X, 
  Zap, 
  ArrowRight,
  Clipboard,
  FileCheck
} from 'lucide-react';

interface ResultFileUploaderProps {
  onImportResults: (imported: TestResultValue[]) => void;
  language: 'mr' | 'en';
}

export const ResultFileUploader: React.FC<ResultFileUploaderProps> = ({
  onImportResults,
  language,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [rawText, setRawText] = useState('');
  const [parsedPreview, setParsedPreview] = useState<ParsedResultItem[]>([]);
  const isMr = language === 'mr';

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setRawText(content);
      const parsed = parseMachineResultFile(content);
      setParsedPreview(parsed);
    };
    reader.readAsText(file);
  };

  const handleTextChange = (text: string) => {
    setRawText(text);
    const parsed = parseMachineResultFile(text);
    setParsedPreview(parsed);
  };

  // Sample Analyzer Data Presets
  const loadSampleCBCFile = () => {
    const sample = `HGB,13.8,g/dL
RBC,4.82,mill/cumm
WBC,7600,/cumm
PLT,280000,/cumm
PCV,42.5,%
NEU,62,%
LYM,30,%
EOS,4,%
MON,4,%
ESR,12,mm/1st hr`;
    handleTextChange(sample);
  };

  const loadSampleBioFile = () => {
    const sample = `FBS,94,mg/dL
PPBS,132,mg/dL
HbA1c,5.6,%
Cholesterol,185,mg/dL
Triglycerides,140,mg/dL
HDL,48,mg/dL
Creatinine,0.9,mg/dL
Urea,26,mg/dL`;
    handleTextChange(sample);
  };

  const handleConfirmImport = () => {
    if (parsedPreview.length === 0) return;

    const testResults: TestResultValue[] = parsedPreview.map((item, idx) => {
      const numeric = parseFloat(item.value.replace(/,/g, ''));
      return {
        testId: item.matchedTestId || `import-${idx}-${Date.now()}`,
        testName: item.testName,
        marathiName: item.marathiName || item.testName,
        category: item.category,
        result: item.value,
        numericResult: isNaN(numeric) ? null : numeric,
        unit: item.unit || '',
        normalRange: item.normalRange || 'Normal',
        status: 'normal',
        fee: 120,
        customNote: 'मशीन फाईलमधून ऑटो-इम्पोर्ट (Imported from Analyzer)',
      };
    });

    onImportResults(testResults);
    setIsOpen(false);
    setRawText('');
    setParsedPreview([]);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold shadow-xs transition cursor-pointer"
        title={isMr ? "मशीन/लॅब रिझल्ट फाईल अपलोड करून आपोआप डेटा व कॅल्क्युलेशन्स भरा" : "Upload lab analyzer file or paste results for auto-calculation"}
      >
        <Cpu className="w-3.5 h-3.5 text-indigo-200" />
        <span>{isMr ? '📁 रिझल्ट फाईल अपलोड / ऑटो-कॅल्क्युलेशन' : '📁 Upload Machine Result File'}</span>
      </button>

      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6 animate-in fade-in overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden text-slate-800 my-auto">
            {/* Header */}
            <div className="bg-gradient-to-r from-indigo-900 via-sky-900 to-slate-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-white/10 rounded-xl">
                  <Cpu className="w-5 h-5 text-sky-300" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base font-['Mukta']">
                    {isMr ? 'मशीन रिझल्ट फाईल अपलोड व ऑटो-कॅल्क्युलेशन' : 'Machine Result File Upload & Auto-Calculations'}
                  </h3>
                  <p className="text-xs text-sky-200">
                    {isMr
                      ? 'सेल काउंटर किंवा बायोकेमिस्ट्री मशिनची CSV/TXT फाईल अपलोड करा, सर्व निकाल आणि रेशो आपोआप भरले जातील'
                      : 'Upload analyzer output CSV/TXT or paste values for instant automatic computation'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="flex items-center gap-1 px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-lg transition cursor-pointer shadow-xs"
              >
                ✕ <span>{isMr ? 'बंद करा' : 'Close'}</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 text-xs">
              {/* Presets and Upload controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                <div>
                  <span className="font-bold text-slate-800 text-xs block">
                    {isMr ? '१. मशिनची फाईल निवडा (CSV / TXT):' : '1. Choose Machine File:'}
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Mindray, Sysmex, Horiba, Erba किंवा कोणतीही CSV फाईल
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg transition cursor-pointer shadow-xs">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isMr ? 'संगणकावरून फाईल निवडा' : 'Browse File'}</span>
                    <input
                      type="file"
                      accept=".txt,.csv,.tsv,.json,.dat"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {/* Sample testing buttons */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500">
                  {isMr ? 'किंवा चाचणीसाठी डेमो सॅम्पल निवडा:' : 'Or load demo sample:'}
                </span>
                <button
                  type="button"
                  onClick={loadSampleCBCFile}
                  className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold rounded border border-rose-200 transition cursor-pointer"
                >
                  {isMr ? '🩸 CBC मशीन सॅम्पल' : 'CBC Sample'}
                </button>
                <button
                  type="button"
                  onClick={loadSampleBioFile}
                  className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 font-semibold rounded border border-amber-200 transition cursor-pointer"
                >
                  {isMr ? '🧪 शुगर + लिपिड सॅम्पल' : 'Lipid & Sugar Sample'}
                </button>
              </div>

              {/* Text Area */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isMr ? 'किंवा मशिनचा डेटा थेट येथे पेस्ट (Paste) करा:' : 'Or paste machine data directly:'}
                </label>
                <textarea
                  rows={4}
                  value={rawText}
                  onChange={(e) => handleTextChange(e.target.value)}
                  placeholder="e.g.&#10;HGB,13.5,g/dL&#10;WBC,8400,/cumm&#10;PLT,250000,/cumm"
                  className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-xs focus:bg-white focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Detected Parameters Preview */}
              {parsedPreview.length > 0 && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-950 text-xs flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      {isMr ? 'ओळखलेले चाचणी निकाल (Detected Parameters):' : 'Detected Parameters:'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-900 font-bold text-[10px]">
                      {parsedPreview.length} {isMr ? 'चाचण्या' : 'tests'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto p-1">
                    {parsedPreview.map((item, idx) => (
                      <div key={idx} className="p-1.5 bg-white rounded border border-emerald-200 text-[11px] flex justify-between">
                        <span className="font-semibold text-slate-800 truncate">{item.testName}</span>
                        <span className="font-mono font-bold text-emerald-700 shrink-0 ml-1">
                          {item.value} {item.unit}
                        </span>
                      </div>
                    ))}
                  </div>

                  <p className="text-[11px] text-emerald-800 font-medium pt-1">
                    {isMr
                      ? '💡 इम्पोर्ट केल्यानंतर MCV, MCH, MCHC, VLDL, LDL व इतर सर्व रेशो आपोआप कॅल्क्युलेट होतील!'
                      : '💡 Upon import, all medical ratios (MCV, MCH, MCHC, VLDL, LDL, BUN, etc.) will auto-calculate!'}
                  </p>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-100 border-t border-slate-200 flex justify-between items-center">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs rounded-xl border border-rose-200 transition cursor-pointer"
              >
                {isMr ? '← मागे जा / बंद करा' : '← Back / Close'}
              </button>

              <button
                type="button"
                disabled={parsedPreview.length === 0}
                onClick={handleConfirmImport}
                className={`px-5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-md ${
                  parsedPreview.length > 0
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                    : 'bg-slate-300 text-slate-500 cursor-not-allowed'
                }`}
              >
                <Zap className="w-4 h-4 text-emerald-200" />
                <span>{isMr ? 'सर्व निकाल व रेशो ऑटो-कॅल्क्युलेट करा' : 'Auto-Import & Compute All'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
