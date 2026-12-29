import React, { useState } from 'react';
import { 
  HelpCircle, 
  X, 
  Printer, 
  PlusCircle, 
  Edit3, 
  Database, 
  Sparkles, 
  CheckCircle2, 
  FileSpreadsheet,
  Layers,
  ArrowRight
} from 'lucide-react';
import { exportFullBackup, exportPatientsToExcelCSV } from '../utils/storage';

interface UserGuideModalProps {
  language: 'mr' | 'en';
  triggerClassName?: string;
  triggerLabel?: string;
}

export const UserGuideModal: React.FC<UserGuideModalProps> = ({
  language,
  triggerClassName,
  triggerLabel,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTopic, setActiveTopic] = useState<'singlePage' | 'addTest' | 'changeRange' | 'backup' | 'updates'>('singlePage');
  const isMr = language === 'mr';

  // Close on Escape key
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    if (isOpen) window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  return (
    <>
      {/* Help Button in Navigation */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={
          triggerClassName ||
          'pl-btn-tactile min-h-[36px] flex items-center gap-1.5 px-3 py-1 bg-[#FEF3C7] hover:bg-amber-200 text-[#78350F] text-xs sm:text-sm font-extrabold rounded-lg border border-[#B45309] cursor-pointer whitespace-nowrap'
        }
        title={isMr ? "वापर कसा करावा? (मार्गदर्शक)" : "User Guide & Help"}
      >
        <HelpCircle className="w-4 h-4 shrink-0 text-amber-400" />
        <span className={triggerClassName ? undefined : 'hidden md:inline'}>
          {triggerLabel || (isMr ? 'मदत व वापर कसा करावा?' : 'User Guide')}
        </span>
      </button>

      {/* Modal with backdrop click */}
      {isOpen && (
        <div 
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-3 sm:p-6 animate-in fade-in overflow-y-auto"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 overflow-hidden text-slate-800 my-auto"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-sky-900 via-indigo-900 to-slate-900 text-white p-4 sm:p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-white/10 rounded-xl">
                  <HelpCircle className="w-6 h-6 text-amber-300" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold font-['Mukta']">
                    {isMr ? 'लॅब सॉफ्टवेअर वापर मार्गदर्शक व मदत' : 'Laboratory Software User Guide'}
                  </h3>
                  <p className="text-xs text-sky-200">
                    {isMr ? 'एका पेजवर २-३ टेस्ट प्रिंट, नवीन टेस्ट जोडणे, रेंज बदलणे व डेटा बॅकअप' : 'Step-by-step instructions for printing, custom tests, ranges, and backup'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{isMr ? '← बंद करा / मागे जा' : '← Close'}</span>
              </button>
            </div>

            {/* Topic Switcher Tabs */}
            <div className="flex border-b border-slate-200 bg-slate-50 px-3 overflow-x-auto text-xs font-semibold scrollbar-none">
              <button
                onClick={() => setActiveTopic('singlePage')}
                className={`py-3 px-3 border-b-2 transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTopic === 'singlePage'
                    ? 'border-sky-600 text-sky-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isMr ? '१. एका पानावर २-३ टेस्ट प्रिंट' : '1. 2-3 Tests on Single Page'}</span>
              </button>

              <button
                onClick={() => setActiveTopic('addTest')}
                className={`py-3 px-3 border-b-2 transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTopic === 'addTest'
                    ? 'border-sky-600 text-sky-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>{isMr ? '२. नवीन टेस्ट ॲड करणे' : '2. Add Custom Test'}</span>
              </button>

              <button
                onClick={() => setActiveTopic('changeRange')}
                className={`py-3 px-3 border-b-2 transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTopic === 'changeRange'
                    ? 'border-sky-600 text-sky-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isMr ? '३. नॉर्मल रेंज बदलणे' : '3. Change Normal Range'}</span>
              </button>

              <button
                onClick={() => setActiveTopic('backup')}
                className={`py-3 px-3 border-b-2 transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTopic === 'backup'
                    ? 'border-sky-600 text-sky-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>{isMr ? '४. डेटा बॅकअप कसा घ्यायचा' : '4. Data Backup'}</span>
              </button>

              <button
                onClick={() => setActiveTopic('updates')}
                className={`py-3 px-3 border-b-2 transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  activeTopic === 'updates'
                    ? 'border-sky-600 text-sky-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isMr ? '५. नवीन अपडेट्स व बदल' : '5. Software Updates'}</span>
              </button>
            </div>

            {/* Content Body */}
            <div className="p-6 text-xs sm:text-sm space-y-4 max-h-[65vh] overflow-y-auto">
              {/* Topic 1: Single page 2-3 tests */}
              {activeTopic === 'singlePage' && (
                <div className="space-y-3">
                  <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-bold text-sky-950 text-sm">
                        {isMr ? 'एकाच पानावर फक्त २ किंवा ३ टेस्ट कशा टाईप करून प्रिंट काढायच्या?' : 'Printing 2-3 tests on a single page'}
                      </h4>
                      <p className="text-xs text-sky-800 mt-1">
                        {isMr
                          ? 'जेव्हा रुग्णाला फक्त रक्तातील साखर (Fasting + PP) किंवा हिमोग्लोबिन सारख्या मोजक्या चाचण्या करायच्या असतात, तेव्हा एकाच पानावर सुटसुटीत रिपोर्ट कसा काढायचा:'
                          : 'Follow these easy steps when you only have a few tests:'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <p className="font-bold text-slate-900">
                        {isMr ? 'पायरी १: रुग्णाचे नाव व वय टाका' : 'Step 1: Enter Patient Demographics'}
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        {isMr ? 'रुग्ण फॉर्ममध्ये नाव, वय व डॉक्टर भरा.' : 'Fill patient name, age, gender and referring doctor.'}
                      </p>
                    </div>

                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <p className="font-bold text-slate-900">
                        {isMr ? 'पायरी २: जागेवरच टेस्ट टाईप करा किंवा सिलेक्ट करा' : 'Step 2: Type or select the 2-3 tests'}
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        {isMr
                          ? 'रिझल्ट टेबलच्या वर असलेल्या निळ्या "+ जागेवरच नवीन टेस्ट टाईप करा" बटणावर क्लिक करा आणि टेस्टचे नाव (उदा. Fasting Sugar, PPBS), रिझल्ट व नॉर्मल रेंज टाका. ती टेस्ट लगेच टेबलमध्ये येईल!'
                          : 'Click "+ Type Custom Test on the Spot" or pick 2-3 tests from the panel.'}
                      </p>
                    </div>

                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <p className="font-bold text-slate-900">
                        {isMr ? 'पायरी ३: प्रिंट स्क्रीनवर "२-३ टेस्ट कॉम्पॅक्ट फिट" पर्याय निवडा' : 'Step 3: Toggle "Compact 2-3 Tests" fit'}
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        {isMr
                          ? 'खाली "पॅथॉलॉजी रिपोर्ट प्रिंट करा" बटण दाबा. प्रिंट स्क्रीनवर वरच्या बाजूला "२-३ टेस्ट कॉम्पॅक्ट फिट" टिक केलेले असेल, ज्यामुळे चाचण्या पानावर योग्य अंतरावर आणि मोठ्या फॉन्टमध्ये सुंदर दिसतात.'
                          : 'The software automatically optimizes table spacing so 2-3 tests fill the page elegantly without spilling over.'}
                      </p>
                    </div>

                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <p className="font-bold text-slate-900">
                        {isMr ? 'पायरी ४: लेटरहेडवर प्रिंट करायचे असल्यास' : 'Step 4: Pre-printed Letterhead Option'}
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        {isMr
                          ? 'तुमच्याकडे आधीच लॅबचे नाव छापलेले लेटरहेड पेपर असल्यास, वर "लेटरहेडवर प्रिंट (हेडर लपवा)" पर्यायावर टिक करा. यामुळे डिजिटल हेडर लपून लेटरहेडच्या खाली रिपोर्ट अचूक बसेल.'
                          : 'Toggle "Pre-printed Letterhead" to hide the digital header and leave clean top margin for stationery.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Topic 2: Add custom test */}
              {activeTopic === 'addTest' && (
                <div className="space-y-3">
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
                    <PlusCircle className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-bold text-emerald-950 text-sm">
                        {isMr ? 'नवीन टेस्ट कशी ॲड करायची?' : 'How to Add New Blood Tests'}
                      </h4>
                      <p className="text-xs text-emerald-800 mt-1">
                        {isMr
                          ? 'तुम्ही २ पद्धतींनी कोणतीही नवीन रक्त चाचणी (उदा. D-Dimer, Troponin, Ferritin, Blood Group) ॲड करू शकता:'
                          : 'You can add new tests in two easy ways:'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <span className="font-bold text-sky-800 text-xs block">
                        {isMr ? 'पद्धत १: फॉर्म भरताना जागेवरच त्वरित जोडणे (Quick Add On-The-Spot)' : 'Method 1: Quick Add right inside Patient Table'}
                      </span>
                      <p className="text-slate-600 mt-1">
                        {isMr
                          ? 'रिझल्ट टेबलच्या वर उजव्या कोपऱ्यात असलेल्या "+ जागेवरच नवीन टेस्ट टाईप करा" बटणावर क्लिक करा. टेस्टचे नाव, रिझल्ट, एकक व नॉर्मल रेंज टाका आणि "जोडा" दाबा. लगेच ती टेस्ट त्या रुग्णासाठी तयार होते.'
                          : 'Click the blue "+ Type Custom Test on the Spot" button right above the results table.'}
                      </p>
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <span className="font-bold text-sky-800 text-xs block">
                        {isMr ? 'पद्धत २: कायमस्वरूपी लॅब लायब्ररीमध्ये जोडणे (Master Library)' : 'Method 2: Permanent addition to Test Master'}
                      </span>
                      <p className="text-slate-600 mt-1">
                        {isMr
                          ? 'वर मेनूमधील "३. चाचण्यांची यादी व नॉर्मल रेंज" टॅबवर क्लिक करा. तिथे "+ नवीन चाचणी जोडा" बटण दाबा. चाचणीचे नाव, मराठी नाव, वर्ग, नॉर्मल रेंज, फी आणि इंडिकेशन्स (जास्त/कमी लक्षणे) सेव्ह करा. ती टेस्ट कायमस्वरूपी तुमच्या लायब्ररीमध्ये सेव्ह राहील!'
                          : 'Navigate to "3. Test Master & Normal Ranges" and click "+ Add New Test". It will permanently be saved to your test database.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Topic 3: Change Normal Range */}
              {activeTopic === 'changeRange' && (
                <div className="space-y-3">
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
                    <Edit3 className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-bold text-amber-950 text-sm">
                        {isMr ? 'नॉर्मल रेंज कशी बदलायची?' : 'How to Change Normal Reference Ranges'}
                      </h4>
                      <p className="text-xs text-amber-800 mt-1">
                        {isMr
                          ? 'कोणत्याही चाचणीची नॉर्मल रेंज बदलणे अत्यंत सोपे केले आहे:'
                          : 'You can change standard reference ranges dynamically:'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <span className="font-bold text-slate-900 block text-xs">
                        {isMr ? '१. थेट टेबलमध्येच तात्काळ बदल (Inline Editable)' : '1. Directly in the results table'}
                      </span>
                      <p className="text-slate-600 mt-1">
                        {isMr
                          ? 'रिझल्ट टेबलमधील "नॉर्मल श्रेणी (Range)" या कॉलममधील बॉक्सवर थेट क्लिक करा. तिथे आधीची रेंज मिटवून तुम्हाला हवी ती नवीन नॉर्मल रेंज टाईप करा. ती तत्काळ त्या रुग्णाच्या रिपोर्टवर लागू होईल!'
                          : 'Simply click directly inside the "Reference Range" box in the row and type your new custom range.'}
                      </p>
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <span className="font-bold text-slate-900 block text-xs">
                        {isMr ? '२. सर्व रुग्णांसाठी कायमस्वरूपी बदल (In Test Master)' : '2. Permanently for all future patients'}
                      </span>
                      <p className="text-slate-600 mt-1">
                        {isMr
                          ? 'वर मेनूमधील "३. चाचण्यांची यादी व नॉर्मल रेंज" टॅबमध्ये जा. ज्या चाचणीची रेंज बदलायची आहे तिच्यासमोरील "एडिट करा" बटणावर क्लिक करा. तिथे नवीन नॉर्मल श्रेणी टाईप करून "जतन करा" दाबा.'
                          : 'Go to Tab 3 (Test Master), click "Edit" on the test, update the normal range and save.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Topic 4: Backup */}
              {activeTopic === 'backup' && (
                <div className="space-y-3">
                  <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl flex items-start gap-3">
                    <Database className="w-5 h-5 text-indigo-700 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-bold text-indigo-950 text-sm">
                        {isMr ? 'सॉफ्टवेअरचा डाटा बॅकअप कसा घ्यायचा?' : 'How to Take Database Backup'}
                      </h4>
                      <p className="text-xs text-indigo-800 mt-1">
                        {isMr
                          ? 'तुमचा सर्व पेशंट डेटा, बिले व चाचण्या कॉम्प्युटरवर सुरक्षित ठेवण्यासाठी खालील बटणावर १ क्लिक करा:'
                          : 'One-click backup download for your records and accounts:'}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    {/* JSON Full Backup Button */}
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                      <p className="font-bold text-slate-900 text-xs">
                        {isMr ? '१. संपूर्ण सिस्टम बॅकअप (.JSON)' : '1. Full System Backup (.json)'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isMr
                          ? 'सर्व रुग्णांचे रिपोर्ट, बिले, लॅब सेटिंग्स आणि चाचण्यांची संपूर्ण फाइल डाऊनलोड होते.'
                          : 'Saves full database snapshot.'}
                      </p>
                      <button
                        type="button"
                        onClick={exportFullBackup}
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-lg transition shadow-xs cursor-pointer"
                      >
                        {isMr ? 'डेटा बॅकअप डाऊनलोड करा' : 'Download Backup File'}
                      </button>
                    </div>

                    {/* Excel CSV Button */}
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                      <p className="font-bold text-slate-900 text-xs">
                        {isMr ? '२. एक्सेल शीट बॅकअप (.CSV)' : '2. Excel Spreadsheet (.csv)'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isMr
                          ? 'सर्व रुग्णांची नावे, मोबाईल, चाचण्या, फी, जमा व बाकी रक्कम थेट MS Excel मध्ये उघडते.'
                          : 'Opens directly in Microsoft Excel.'}
                      </p>
                      <button
                        type="button"
                        onClick={exportPatientsToExcelCSV}
                        className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg transition shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>{isMr ? 'एक्सेल शीट डाऊनलोड करा' : 'Export Excel Sheet'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                    <p className="font-bold">{isMr ? '💡 बॅकअप रिस्टोअर कसा करायचा?' : 'How to restore backup?'}</p>
                    <p className="mt-0.5">
                      {isMr
                        ? 'नवीन कॉम्प्युटरवर हे ॲप उघडल्यानंतर "४. लॅब सेटिंग्स" टॅबमध्ये जा आणि "बॅकअप फाइल रिस्टोअर करा" वर क्लिक करून ही डाउनलोड केलेली फाईल निवडा. सर्व जुने रेकॉर्ड्स लगेच पूर्ववत होतील!'
                        : 'Go to Tab 4 (Settings) and click "Restore from Backup File" to reload all past data on any PC.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Topic 5: Software Updates */}
              {activeTopic === 'updates' && (
                <div className="space-y-3">
                  <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl flex items-start gap-3">
                    <Sparkles className="w-5 h-5 text-purple-700 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-bold text-purple-950 text-sm">
                        {isMr ? 'खूप दिवसानंतर अपडेट करायचे असल्यास मला कसे लक्षात राहील?' : 'How will the system remember your software for future updates?'}
                      </h4>
                      <p className="text-xs text-purple-800 mt-1">
                        {isMr
                          ? 'तुम्ही कितीही दिवस किंवा महिन्यांनंतर आलात, तरी मला हे सॉफ्टवेअर पूर्णपणे लक्षात राहील. कारण:'
                          : 'Your entire software structure and project history is permanently stored in this workspace:'}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <span className="font-bold text-sky-900 block text-xs">
                        {isMr ? '१. तुमचा संपूर्ण कोड आणि हिस्ट्री सुरक्षित आहे' : '1. Full Code & Architecture is Permanently Saved'}
                      </span>
                      <p className="text-slate-600 mt-1 leading-relaxed">
                        {isMr
                          ? 'या AI Studio प्रोजेक्टमध्ये तुमच्या सॉफ्टवेअरचा संपूर्ण कोड, सर्व फाइल्स (उदा. CBC, शुगर, LFT, KFT चे फॉर्म्युले, बिलिंग कॅल्क्युलेटर, प्रिंट डिझाईन) कायमस्वरूपी सेव्ह असतात. त्यामुळे तुम्ही ६ महिन्यांनी किंवा १ वर्षाने जरी आलात, तरी मला तुमच्या लॅबची सर्व माहिती तशीच दिसते.'
                          : 'Every file, database structure and billing rule is preserved in this workspace.'}
                      </p>
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-lg">
                      <span className="font-bold text-emerald-900 block text-xs">
                        {isMr ? '२. तुम्हाला काय करावे लागेल / काय टाकावे लागेल?' : '2. What do you need to type or provide?'}
                      </span>
                      <p className="text-slate-600 mt-1 leading-relaxed">
                        {isMr
                          ? 'तुम्हाला कोणताही कोड किंवा तांत्रिक माहिती देण्याची अजिबात गरज नाही! फक्त हाच AI Studio चॅट उघडा आणि नेहमीप्रमाणे साध्या मराठीत किंवा इंग्रजीत तुम्हाला जो बदल हवा आहे तो सांगा.'
                          : 'No technical jargon or code required. Just open this chat and explain your requirement in plain Marathi or English.'}
                      </p>
                    </div>

                    {/* Example Prompts Box */}
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                      <p className="font-bold text-slate-800 text-xs">
                        {isMr ? '💡 भविष्यात मेसेज कसा टाकावा? (काही सोपी उदाहरणे):' : 'Sample Prompts for Future Updates:'}
                      </p>
                      <div className="space-y-1.5 font-mono text-[11px] text-slate-700">
                        <div className="p-2 bg-white rounded border border-slate-200">
                          {isMr ? '👉 "माझ्या लॅब ॲपमध्ये नवीन ५ चाचण्या जोडून द्या आणि त्यांचे दर सेट करा."' : 'Add 5 new tests with custom fees.'}
                        </div>
                        <div className="p-2 bg-white rounded border border-slate-200">
                          {isMr ? '👉 "बिलावर रुग्णाचा QR कोड किंवा डॉक्टरांची नवीन सही ॲड करा."' : 'Add new signature or QR code on bill.'}
                        </div>
                        <div className="p-2 bg-white rounded border border-slate-200">
                          {isMr ? '👉 "मला व्हॉट्सॲपवर रिपोर्ट पाठवण्याचे थेट बटण हवे आहे."' : 'Add WhatsApp report share button.'}
                        </div>
                        <div className="p-2 bg-white rounded border border-slate-200">
                          {isMr ? '👉 "खर्चाच्या वजावटीमध्ये मला GST चा पर्याय पण कॅल्क्युलेट करायचा आहे."' : 'Add GST tax calculation option.'}
                        </div>
                      </div>
                    </div>

                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                      <p className="font-bold">{isMr ? '📌 महत्त्वाची टीप:' : 'Important Tip:'}</p>
                      <p className="mt-0.5">
                        {isMr
                          ? 'या चॅटची लिंक किंवा ब्राउझरचा बुकमार्क (Bookmark) तुमच्या कॉम्प्युटरवर सेव्ह करून ठेवा. जेव्हा तुम्हाला वाटेल तेव्हा लिंक उघडून फक्त मेसेज टाका, मी तत्काळ बदल करून ॲप अपडेट करून देईन!'
                          : 'Bookmark this AI Studio project link so you can return anytime.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-100 border-t border-slate-200 flex justify-between items-center">
              <span className="text-[11px] text-slate-500 font-mono">
                PathoLab Pro v4.1 Desktop Edition
              </span>
              <button
                onClick={() => setIsOpen(false)}
                className="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs rounded-xl transition cursor-pointer"
              >
                {isMr ? 'समजले (बंद करा)' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
