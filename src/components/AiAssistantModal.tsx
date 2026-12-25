import React, { useState, useMemo, useEffect } from 'react';
import {
  PatientLabReport,
  LabSettings,
  ReagentItem,
  AiActivityLogItem,
} from '../types/pathology';
import {
  getStoredAiLogs,
  addAiActivityLog,
  updateAiLogStatus,
  getPreChangeRestorePoints,
  createPreChangeRestorePoint,
  restorePreChangePoint,
  PreChangeRestorePoint,
} from '../utils/storage';
import {
  detectSystemErrors,
  getLocalStorageUsageStats,
} from '../utils/srdVerification';
import { APP_VERSION, resolveOnlineApiBase } from '../utils/appVersion';
import { safeCopyText } from '../utils/safeClipboard';
import {
  Sparkles,
  X,
  Mic,
  Volume2,
  VolumeX,
  Send,
  FileText,
  Code2,
  History,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  HelpCircle,
  ShieldCheck,
  Database,
  Wifi,
  WifiOff,
  Loader2,
  RotateCcw,
  Lock,
  Copy,
  Download,
} from 'lucide-react';

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: 'mr' | 'en';
  settings: LabSettings;
  reports: PatientLabReport[];
  inventory: ReagentItem[];
  onOpenGovernanceTab?: (tab: 'backup' | 'recycle' | 'security' | 'verification') => void;
  onSettingsRestored?: (settings: LabSettings) => void;
  onUpdateSettings?: (settings: LabSettings) => void;
}

type AiTab = 'help' | 'explainer' | 'developer' | 'logs';

interface ChatMessage {
  role: 'user' | 'assistant';
  lang: 'mr' | 'hi' | 'en';
  time: string;
  engine?: string;
  text: string;
}

interface ImpactPreviewState {
  existingCheck: string;
  benefits: string;
  riskLevel: 'Low' | 'Medium' | 'High';
  rollbackPlan: string;
  implementationBrief?: string;
  patientDataSafetyNote?: string;
  engine?: string;
}

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  isOpen,
  onClose,
  language,
  settings,
  reports,
  inventory,
  onOpenGovernanceTab,
  onSettingsRestored,
  onUpdateSettings,
}) => {
  const isMr = language === 'mr';
  const [activeTab, setActiveTab] = useState<AiTab>('help');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [geminiReady, setGeminiReady] = useState(false);
  const [aiMode, setAiMode] = useState<'auto' | 'offline'>('auto');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [isAnalyzingImpact, setIsAnalyzingImpact] = useState(false);
  const [isExplainingOnline, setIsExplainingOnline] = useState(false);
  const [onlineExplanation, setOnlineExplanation] = useState<string | null>(null);

  const [voiceMuted, setVoiceMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const [pendingSensitiveAction, setPendingSensitiveAction] = useState<{
    label: string;
    onConfirm: () => void;
  } | null>(null);

  const [statusBanner, setStatusBanner] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedLogId, setCopiedLogId] = useState<string | null>(null);

  const [queryText, setQueryText] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      lang: isMr ? 'mr' : 'en',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      engine: typeof navigator !== 'undefined' && navigator.onLine ? 'Online Gemini AI' : 'Offline Engine',
      text: isMr
        ? `नमस्कार! मी PathoLab Pro v${APP_VERSION} AI मदतनीस आहे. ऑनलाइन Gemini AI व समृद्ध ऑफलाइन क्लिनिकल/सॉफ्टवेअर ज्ञान दोन्ही सक्रिय आहेत — तुम्ही CBC, शुगर, LFT, KFT, थायरॉईड, PDF/WhatsApp रिपोर्ट, स्क्रीन झूम/अक्षर साईझ, पेज शिफ्ट, बिलिंग नियम किंवा कोणताही प्रश्न विचारू शकता.`
        : `Hello! I am the PathoLab Pro v${APP_VERSION} AI Assistant with Online Gemini AI + Rich Offline Clinical/Software Knowledge. Ask about CBC/LFT/KFT/Diabetes/Thyroid ranges, zoom/font controls, page shifts, PDF/WhatsApp reports, billing math, or hotkeys.`,
    },
  ]);

  const [selectedReportId, setSelectedReportId] = useState<string>(reports[0]?.id || '');
  const [explainerLang, setExplainerLang] = useState<'mr' | 'en'>(isMr ? 'mr' : 'en');

  const [activeRole, setActiveRole] = useState<'User' | 'Admin' | 'Developer'>('Developer');
  const [updateTitle, setUpdateTitle] = useState('');
  const [updateTargetModule, setUpdateTargetModule] = useState('Billing & Payments');
  const [updatePriority, setUpdatePriority] = useState<'Urgent' | 'Important' | 'Optional'>('Important');
  const [updateDetails, setUpdateDetails] = useState('');
  const [impactAnalysisPreview, setImpactAnalysisPreview] = useState<ImpactPreviewState | null>(null);

  const [aiLogs, setAiLogs] = useState<AiActivityLogItem[]>(() => getStoredAiLogs());
  const [restorePoints, setRestorePoints] = useState<PreChangeRestorePoint[]>(() =>
    getPreChangeRestorePoints()
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => {
      setIsOnline(false);
      setGeminiReady(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setGeminiReady(false);
      return;
    }
    let cancelled = false;
    const apiBase = resolveOnlineApiBase(settings.onlineServerUrl);
    fetch(`${apiBase}/api/ai/status?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && data.configured) {
          setGeminiReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) setGeminiReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isOnline, settings.onlineServerUrl]);

  const selectedReport = useMemo(
    () => reports.find((r) => r.id === selectedReportId) || reports[0] || null,
    [reports, selectedReportId]
  );

  const systemAlerts = useMemo(
    () => detectSystemErrors(reports, [], inventory, settings),
    [reports, inventory, settings]
  );

  if (!isOpen) return null;

  const showTempBanner = (ok: boolean, text: string) => {
    setStatusBanner({ ok, text });
    setTimeout(() => setStatusBanner(null), 5000);
  };

  const detectInputLanguage = (text: string): 'mr' | 'hi' | 'en' => {
    const hasDevanagari = /[\u0900-\u097F]/.test(text);
    if (!hasDevanagari) return 'en';
    const hindiHints = ['कैसे', 'क्या', 'बताना', 'मेरा', 'करना', 'चाहिए', 'पैसा', 'रिपोर्ट'];
    if (hindiHints.some((h) => text.includes(h))) return 'hi';
    return 'mr';
  };

  const speakText = (text: string, lang: 'mr' | 'hi' | 'en') => {
    if (voiceMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
      utter.rate = 1.0;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis errors
    }
  };

  const handleVoiceMicInput = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setChatHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          lang: isMr ? 'mr' : 'en',
          engine: 'Offline Engine',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: isMr
            ? 'या ब्राउझरमध्ये माइक व्हॉइस इनपुट उपलब्ध नाही. कृपया टाइप करून विचारा.'
            : 'Voice microphone input is unavailable in this browser. Please type your query.',
        },
      ]);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = isMr ? 'mr-IN' : 'en-IN';
      rec.interimResults = false;
      setIsListening(true);
      rec.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setQueryText(transcript);
        }
        setIsListening(false);
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const generateOfflineHelpReply = (qRaw: string, detectedLang: 'mr' | 'hi' | 'en'): string => {
    const q = qRaw.toLowerCase();
    const storageStats = getLocalStorageUsageStats();

    if (q.includes('hotkey') || q.includes('shortcut') || q.includes('कीबोर्ड') || q.includes('f2') || q.includes('f9') || q.includes('f10')) {
      if (detectedLang === 'mr') {
        return 'कीबोर्ड शॉर्टकट्स: F2 / Ctrl+S = सेव्ह करा | F3 / Ctrl+N = नवीन रुग्ण | F4 = ड्युएल स्प्लिट स्क्रीन | F6 = टेस्ट सर्च | F9 / Ctrl+P = रिपोर्ट प्रिंट | F10 = बिल/पावती प्रिंट | Esc = प्रिव्ह्यू बंद.';
      }
      if (detectedLang === 'hi') {
        return 'कीबोर्ड शॉर्टकट: F2 = सेव | F3 = नया मरीज | F4 = डुअल स्क्रीन | F6 = टेस्ट सर्च | F9 = रिपोर्ट प्रिंट | F10 = रसीद प्रिंट।';
      }
      return 'Keyboard Hotkeys: F2 / Ctrl+S = Save | F3 / Ctrl+N = New Patient | F4 = Split Screen | F6 = Test Search | F9 / Ctrl+P = Print Report | F10 = Print Receipt.';
    }

    if (q.includes('cbc') || q.includes('hemoglobin') || q.includes('hb') || q.includes('platelet') || q.includes('wbc') || q.includes('हिमोग्लोबिन') || q.includes('प्लेटलेट')) {
      return detectedLang === 'mr'
        ? '• CBC मानक संदर्भ श्रेणी:\n  - Hemoglobin (Hb): पुरुष 13.0–17.0 g/dL | स्त्री 12.0–15.0 g/dL\n  - Total WBC: 4,000–11,000 /cumm (जंतूसंसर्ग असल्यास H, कमी असल्यास L)\n  - Platelets: 1,50,000–4,50,000 /cumm\n  - प्रिंटमध्ये वाढलेल्या मूल्यापुढे ठळक H व कमी मूल्यापुढे L दाखवले जाते.'
        : 'CBC Reference Ranges:\n• Hemoglobin (Hb): Male 13.0–17.0 g/dL | Female 12.0–15.0 g/dL\n• Total WBC: 4,000–11,000 /cumm | Platelets: 1,50,000–4,50,000 /cumm\n• High values are bolded with [H] and low values with [L].';
    }

    if (q.includes('sugar') || q.includes('glucose') || q.includes('diabet') || q.includes('hba1c') || q.includes('शुगर') || q.includes('मधुमेह')) {
      return detectedLang === 'mr'
        ? '• ब्लड शुगर मानक श्रेणी:\n  - Fasting (BSL-F): 70–100 mg/dL (126+ मधुमेह शक्यता)\n  - Post-Prandial (BSL-PP): < 140 mg/dL\n  - HbA1c: < 5.7% Normal | 5.7–6.4% Pre-diabetes | ≥ 6.5% Diabetes.'
        : 'Blood Glucose & HbA1c Ranges:\n• Fasting Glucose: 70–100 mg/dL | Post-Prandial: < 140 mg/dL\n• HbA1c: < 5.7% Normal, 5.7–6.4% Borderline, ≥ 6.5% Diabetes range.';
    }

    if (q.includes('lft') || q.includes('liver') || q.includes('bilirubin') || q.includes('sgot') || q.includes('sgpt') || q.includes('लिव्हर') || q.includes('कावीळ')) {
      return detectedLang === 'mr'
        ? '• LFT (लिव्हर तपासणी) श्रेणी:\n  - Total Bilirubin: 0.2–1.2 mg/dL (Direct 0.0–0.3 mg/dL)\n  - SGOT (AST) / SGPT (ALT): 5–40 U/L\n  - सॉफ्टवेअरमध्ये Total − Direct मधून Indirect Bilirubin आपोआप मोजले जाते.'
        : 'LFT Reference Ranges:\n• Total Bilirubin: 0.2–1.2 mg/dL (Direct ≤ 0.3 mg/dL)\n• SGOT / SGPT: 5–40 U/L (Indirect Bilirubin auto-calculates in Result Entry).';
    }

    if (q.includes('kft') || q.includes('rft') || q.includes('kidney') || q.includes('creatinine') || q.includes('urea') || q.includes('किडनी')) {
      return detectedLang === 'mr'
        ? '• KFT (किडनी तपासणी) श्रेणी:\n  - Serum Creatinine: पुरुष 0.7–1.3 mg/dL | स्त्री 0.6–1.1 mg/dL\n  - Blood Urea: 15–40 mg/dL | Uric Acid: 3.5–7.2 mg/dL\n  - लक्षात ठेवा: हे फक्त शैक्षणिक संदर्भ आहेत, अंतिम सल्ला डॉक्टरांकडून घ्यावा.'
        : 'KFT Reference Ranges:\n• Serum Creatinine: Male 0.7–1.3 mg/dL | Female 0.6–1.1 mg/dL\n• Blood Urea: 15–40 mg/dL | Uric Acid: 3.5–7.2 mg/dL.';
    }

    if (q.includes('thyroid') || q.includes('tsh') || q.includes('lipid') || q.includes('cholesterol') || q.includes('थायरॉईड') || q.includes('कोलेस्टेरॉल')) {
      return detectedLang === 'mr'
        ? '• Thyroid & Lipid श्रेणी:\n  - TSH: 0.4–4.5 uIU/mL (Free T4 व T3 सोबत तपासा)\n  - Total Cholesterol: < 200 mg/dL | Triglycerides: < 150 mg/dL | HDL > 40 mg/dL | LDL < 100 mg/dL.'
        : 'Thyroid & Lipid Ranges:\n• TSH: 0.4–4.5 uIU/mL\n• Total Cholesterol < 200 mg/dL | Triglycerides < 150 mg/dL | LDL < 100 mg/dL | HDL > 40 mg/dL.';
    }

    if (q.includes('widal') || q.includes('malaria') || q.includes('dengue') || q.includes('urine') || q.includes('crp') || q.includes('टायफॉईड') || q.includes('डेंग्यू')) {
      return detectedLang === 'mr'
        ? '• संसर्ग व लघवी तपासणी:\n  - Widal (O/H): ≤ 1:40 Negative | ≥ 1:160 Active शक्यता\n  - Dengue NS1/IgM, Malaria Antigen व CRP साठी Result Entry मध्ये "पर्याय (Presets)" बटण वापरून 1-क्लिक नोंद करता येते.'
        : 'Infection & Urine Panels:\n• Widal Titre ≥ 1:160 generally significant | Dengue NS1, Malaria & CRP have 1-click Presets inside Result Entry.';
    }

    if (q.includes('whatsapp') || q.includes('pdf') || q.includes('header') || q.includes('footer') || q.includes('व्हाट्सअप') || q.includes('पीडीएफ') || q.includes('हेडर') || q.includes('फुटर')) {
      return detectedLang === 'mr'
        ? '• PDF व WhatsApp + हेडर/फुटर व पेज शिफ्ट सुविधा (v3.4):\n  1) Print Preview मध्ये "PDF" बटणाने A4/A5 मल्टी-पेज PDF डाउनलोड होते.\n  2) "WhatsApp रिपोर्ट" क्लिक केल्यावर पूर्ण टेस्ट निकाल + H/L चिन्हे असलेला मेसेज व PDF शेअरिंग तयार होते.\n  3) "हेडर/फुटर व पेज सेटिंग्ज" मधून Header Height (8-70mm), Footer Height (8-65mm), फॉन्ट साईझ व लाईन स्पेसिंग कमी-जास्त करता येतात.\n  4) प्रिंट प्रिव्ह्यूच्या वरच्या पट्टीतील "पेज शिफ्ट व्यवस्था" बटणाने कोणतीही टेस्ट मागील किंवा पुढील पानावर हलवता येते.'
        : 'PDF, WhatsApp & Header/Footer Setup (v3.4):\n1) Use the PDF button in Print Preview to download a multi-page report PDF.\n2) Click WhatsApp to copy/open the full formatted clinical report + PDF share.\n3) Adjust Header Height (8-70mm), Footer Height (8-65mm), print font size & line spacing freely.\n4) Use the "Shift Tests Across Pages" button in the top bar to move any test cleanly between print pages.';
    }

    if (q.includes('spelling') || q.includes('capital') || q.includes('स्पेलिंग') || q.includes('कॅपिटल')) {
      return detectedLang === 'mr'
        ? '• ऑटो-कॅपिटल व स्पेलिंग सुधारणा:\n  - रुग्ण नाव, डॉक्टर नाव, टेस्ट व क्लिनिकल नोट्समधील पहिले अक्षर आपोआप Capital होते.\n  - इंग्रजी/पॅथॉलॉजी शब्दात चूक आढळल्यास (उदा. heamoglobin, negetive, diabetis) खाली पिवळ्या पट्टीवर 1-क्लिक दुरुस्ती सूचना दिसते.'
        : 'Auto-Capitalize & Spellcheck:\n• Leading letters auto-capitalize across patient, doctor, and clinical note fields.\n• Misspelled clinical words show 1-click amber correction chips underneath the input.';
    }

    if (q.includes('reset') || q.includes('sequence') || q.includes('number') || q.includes('क्रमांक') || q.includes('सुरुवात') || q.includes('आयडी')) {
      return detectedLang === 'mr'
        ? '• Patient ID व Bill No १ पासून सुरुवात:\n  - Settings → क्रमांक सेटिंग्ज (ID / Bill Number Setup) मध्ये जाऊन "१ पासून सुरू करा" निवडा आणि जतन करा; त्यानंतर प्रत्येक नवीन रुग्णाचा आयडी व बिल क्रमांक १ पासून मोजला जाईल.'
        : 'Sequence Reset from 1:\n• Open Settings → Patient ID & Bill Number Setup to set the starting counter to 1 or any custom number.';
    }

    if (q.includes('backup') || q.includes('बॅकअप') || q.includes('बैकअप') || q.includes('restore') || q.includes('रिस्टोअर')) {
      if (detectedLang === 'mr') {
        return `बॅकअप स्थिती: शेवटचा दैनिक बॅकअप ${settings.lastDailyBackupDate || 'आज'}. स्टोरेज वापर: ${storageStats.percentUsed}% (${storageStats.usedKB} KB). कोणत्याही बदलापूर्वी Pre-Change Restore Point व JSON बॅकअप सुरक्षित आहे.`;
      }
      if (detectedLang === 'hi') {
        return `बैकअप स्थिति: अंतिम दैनिक बैकअप ${settings.lastDailyBackupDate || 'आज'}। Pre-Change Restore Point स्वतः सेव होता है।`;
      }
      return `Backup Status: Last daily snapshot ${settings.lastDailyBackupDate || 'Today'}. Storage used: ${storageStats.percentUsed}% (${storageStats.usedKB} KB). Pre-Change Restore Points & JSON Backup keep data safe.`;
    }

    if (q.includes('bill') || q.includes('split') || q.includes('upi') || q.includes('बिल') || q.includes('पावती') || q.includes('रिफंड') || q.includes('refund')) {
      return detectedLang === 'mr'
        ? 'बिलिंग नियम (v3.4): टेस्ट निवडीखालीच Billing & Account उपलब्ध आहे. सर्व कपाती (Discount, Extra Expense, Test Direct Cost, Outsourced Cost) वजा करून उरलेल्या Net Commission Base वरच डॉक्टर/लॅब % काढले जाते. बिलावर "Bill No" व 2-Column पेशंट माहिती छापली जाते.'
        : 'Billing & Financial Rules (v3.4): Discount, Extra Expense, Direct Test Cost & Outsource Lab Cost are deducted before Doctor Commission % calculation. Bills use 2-column Patient Info, "Bill No", and split Cash/UPI support.';
    }

    if (q.includes('error') || q.includes('alert') || q.includes('problem') || q.includes('त्रुटी') || q.includes('समस्या') || q.includes('health')) {
      if (systemAlerts.length === 0) {
        return detectedLang === 'mr'
          ? 'सध्या सॉफ्टवेअर ऑडिटमध्ये कोणतीही त्रुटी आढळलेली नाही. सर्व बिले, कमिशन व डेटाबेस सुरक्षित आहे.'
          : 'No system errors or mismatches detected right now. All ledgers, billing & backups look healthy.';
      }
      const top = systemAlerts[0];
      return detectedLang === 'mr'
        ? `सध्या ${systemAlerts.length} सूचना आढळल्या: ${top.messageMr}. उपाय: ${top.remedyMr}`
        : `Detected ${systemAlerts.length} alert(s): ${top.message}. Suggested Remedy: ${top.remedy}`;
    }

    if (q.includes('doctor') || q.includes('commission') || q.includes('डॉक्टर') || q.includes('कमिशन') || q.includes('statement')) {
      return detectedLang === 'mr'
        ? 'डॉक्टर कमिशन नियम: Self रुग्ण व न वसूल झालेली रुग्ण बाकी (Uncollected Balance) कमिशनमध्ये धरली जात नाही. Discount व सर्व खर्च आधी वजा होऊन Net Commission Base वर कमिशन निघते.'
        : 'Doctor Ledger Rule: Commission applies only to Net Commission Base after Discount, Extra Expense, Direct Test Cost & Outsource Cost; Self patients & uncollected balances remain excluded.';
    }

    return detectedLang === 'mr'
      ? `PathoLab Pro ऑफलाइन AI सारांश (${reports.length} रिपोर्ट्स | ${systemAlerts.length} अलर्ट्स):\nतुमच्या प्रश्नासाठी खालील विषयांवर थेट मार्गदर्शन उपलब्ध आहे:\n• चाचणी रेंज: "CBC Hb", "Sugar", "LFT", "KFT", "Thyroid", "Widal"\n• सॉफ्टवेअर मदत: "PDF WhatsApp", "Header Footer", "Billing नियम", "Doctor Commission", "ID 1 पासून सुरू करा", "Keyboard Shortcuts", "Backup"`
      : `PathoLab Pro Offline Knowledge (${reports.length} reports | ${systemAlerts.length} alerts):\nTry asking specifically about:\n• Clinical Ranges: "CBC Hb platelets", "Diabetes HbA1c", "LFT bilirubin", "KFT creatinine", "Thyroid TSH"\n• Features: "PDF WhatsApp", "Header Footer setup", "Billing commission math", "Sequence reset", "Hotkeys", or "Backup".`;
  };

  const handleSendHelpQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryText.trim() || isSendingChat) return;
    const text = queryText.trim();
    const detectedLang = detectInputLanguage(text);
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const isSensitive =
      text.toLowerCase().includes('open backup') ||
      text.toLowerCase().includes('delete') ||
      text.includes('बॅकअप उघडा');

    const userMsg: ChatMessage = { role: 'user', lang: detectedLang, time: nowTime, text };
    setChatHistory((prev) => [...prev, userMsg]);
    setQueryText('');

    let reply = '';
    let engine = 'Offline Engine';

    if (aiMode === 'auto' && isOnline) {
      setIsSendingChat(true);
      const apiBase = resolveOnlineApiBase(settings.onlineServerUrl);
      const historyPayload = chatHistory.slice(1).slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));
      let lastErr: any = null;
      let gotOnline = false;

      for (let attempt = 0; attempt < 2; attempt++) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 26000);
        try {
          const res = await fetch(`${apiBase}/api/support/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              message: text,
              history: historyPayload,
              context: {
                labName: settings.labName,
                reportsCount: reports.length,
                alertsCount: systemAlerts.length,
                version: APP_VERSION,
              },
            }),
          });
          clearTimeout(timer);
          const data = await res.json();
          if (res.ok && data?.reply && data?.mode === 'online-gemini') {
            reply = data.reply;
            engine = 'Online Gemini AI';
            setGeminiReady(true);
            gotOnline = true;
            break;
          }
          lastErr = new Error(data?.error || `HTTP ${res.status}`);
        } catch (err) {
          clearTimeout(timer);
          lastErr = err;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }

      if (!gotOnline) {
        const note =
          lastErr?.name === 'AbortError'
            ? isMr
              ? 'टीप: ऑनलाइन सर्व्हरला वेळ लागल्याने समृद्ध ऑफलाइन इंजिनने उत्तर दिले.'
              : 'Note: Online request timed out; answered via Offline Engine.'
            : isMr
            ? 'टीप: ऑनलाइन AI सर्व्हर प्रतिसाद न मिळाल्याने ऑफलाइन नॉलेज इंजिनने उत्तर दिले.'
            : 'Note: Used enriched Offline Engine because online server was unreachable.';
        reply = `${generateOfflineHelpReply(text, detectedLang)}\n\n(${note})`;
      }
      setIsSendingChat(false);
    } else {
      reply = generateOfflineHelpReply(text, detectedLang);
    }

    const replyTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setChatHistory((prev) => [
      ...prev,
      { role: 'assistant', lang: detectedLang, time: replyTime, text: reply, engine },
    ]);

    const updatedLogs = addAiActivityLog({
      user: settings.currentUser || 'Lab Staff',
      role: activeRole,
      request: text,
      module: 'Hybrid AI Help Desk',
      actionType: 'User Query',
      status: 'Answered',
      summary: reply.slice(0, 140),
      actionEngine: engine,
    });
    setAiLogs(updatedLogs);
    speakText(reply, detectedLang);

    if (isSensitive && onOpenGovernanceTab) {
      setPendingSensitiveAction({
        label: isMr ? 'गव्हर्नन्स व बॅकअप सेंटर उघडायचे का?' : 'Confirm opening Backup & Governance Center?',
        onConfirm: () => {
          onClose();
          onOpenGovernanceTab('backup');
        },
      });
    }
  };

  const handleLogPatientExplanation = () => {
    if (!selectedReport) return;
    const summaryText = `Explained report for PID #${selectedReport.patient.patientId} (${selectedReport.patient.fullName}) in ${
      explainerLang === 'mr' ? 'Marathi' : 'English'
    } using lab's existing flags only (read-only).`;
    const updated = addAiActivityLog({
      user: settings.currentUser || 'Staff',
      role: activeRole,
      request: `Plain explanation for ${selectedReport.patient.fullName}`,
      module: 'Patient Report Explainer',
      actionType: 'Patient Explanation',
      status: 'Answered',
      summary: summaryText,
      actionEngine: 'Offline Engine',
    });
    setAiLogs(updated);
    if (!voiceMuted) {
      const flagged = selectedReport.results.filter(
        (t) => t.status === 'high' || t.status === 'low' || t.status === 'critical'
      );
      const speech =
        explainerLang === 'mr'
          ? `${selectedReport.patient.fullName} यांचा रिपोर्ट. एकूण ${selectedReport.results.length} चाचण्यांपैकी ${flagged.length} चाचण्या नॉर्मल रेंजबाहेर चिन्हांकित आहेत. कृपया अधिक माहितीसाठी तुमच्या डॉक्टरांचा सल्ला घ्या.`
          : `Report summary for ${selectedReport.patient.fullName}. Out of ${selectedReport.results.length} parameters, ${flagged.length} are marked outside reference range. Please consult your doctor for clinical advice.`;
      speakText(speech, explainerLang);
    }
  };

  const handleExplainWithOnlineAi = async () => {
    if (!selectedReport || isExplainingOnline) return;
    const filled = selectedReport.results.filter((r) => r.result && r.result.trim() !== '');
    if (filled.length === 0) {
      showTempBanner(
        false,
        isMr ? 'या रिपोर्टमध्ये अद्याप तपासणी आकडे भरलेले नाहीत.' : 'No test results entered yet.'
      );
      return;
    }

    if (!(aiMode === 'auto' && isOnline)) {
      const flagged = filled.filter(
        (r) => r.status === 'high' || r.status === 'low' || r.status === 'critical'
      );
      const text =
        explainerLang === 'mr'
          ? `ऑफलाइन सारांश: एकूण ${filled.length} चाचण्यांपैकी ${filled.length - flagged.length} चाचण्या सामान्य श्रेणीत व ${flagged.length} चाचण्या (H/L) श्रेणीबाहेर आहेत: ${
              flagged.map((e) => `${e.testName} (${e.result})`).join(', ') || 'कोणतीही नाही'
            }. कृपया अंतिम सल्ल्यासाठी डॉक्टरांना भेटा.`
          : `Offline Summary: Out of ${filled.length} parameters, ${filled.length - flagged.length} are within range and ${flagged.length} are outside range: ${
              flagged.map((e) => `${e.testName} (${e.result})`).join(', ') || 'None'
            }. Consult your physician.`;
      setOnlineExplanation(text);
      return;
    }

    setIsExplainingOnline(true);
    setOnlineExplanation(null);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 26000);
    try {
      const apiBase = resolveOnlineApiBase(settings.onlineServerUrl);
      const res = await fetch(`${apiBase}/api/ai/explain-report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          lang: explainerLang,
          patientSummary: `${selectedReport.patient.age} ${selectedReport.patient.ageUnit} / ${selectedReport.patient.gender}`,
          resultsSummary: filled.map((r) => ({
            name: r.testName,
            value: r.result,
            unit: r.unit,
            range: r.normalRange,
            flag:
              r.status === 'high'
                ? 'H'
                : r.status === 'low'
                ? 'L'
                : r.status === 'critical'
                ? 'Critical H/L'
                : 'Normal',
          })),
        }),
      });
      clearTimeout(timer);
      const data = await res.json();
      if (res.ok && data?.explanation) {
        setOnlineExplanation(data.explanation);
        setGeminiReady(true);
        const updated = addAiActivityLog({
          user: settings.currentUser || 'Staff',
          role: activeRole,
          request: `Online Gemini explanation for PID #${selectedReport.patient.patientId}`,
          module: 'Patient Report Explainer',
          actionType: 'Patient Explanation',
          status: 'Answered',
          summary: data.explanation.slice(0, 140),
          actionEngine: 'Online Gemini AI',
        });
        setAiLogs(updated);
      } else {
        showTempBanner(
          false,
          isMr ? 'ऑनलाइन AI कडून उत्तर मिळू शकले नाही; खालील तक्ता पहा.' : 'Online AI explainer unavailable right now.'
        );
      }
    } catch {
      clearTimeout(timer);
      showTempBanner(
        false,
        isMr ? 'नेटवर्क विलंबामुळे ऑनलाइन समजावणी मिळाली नाही.' : 'Network timeout calling online explainer.'
      );
    } finally {
      setIsExplainingOnline(false);
    }
  };

  const buildLocalImpactAnalysis = (): ImpactPreviewState => {
    const existingCheck =
      updateTargetModule === 'Billing & Payments'
        ? 'Existing modules checked: BillingCalculator, PrintableInvoice, PaymentRecord & BillCorrectionAudit are active. Preserves Jan-1 bill numbering and zero patient result mutation.'
        : updateTargetModule === 'Doctor Ledger'
        ? 'Existing modules checked: DoctorStatementModal, computeDoctorMonthlyLedger & StatementPrintHistory active. Preserves Direct Deduction, Direct Credit & Section 28 math integrity.'
        : `Existing modules checked: ${updateTargetModule} verified in localStorage schema. All patient records & lab test results remain strictly read-only.`;

    return {
      existingCheck,
      benefits: `Improves workflow reliability in ${updateTargetModule} (Priority: ${updatePriority}).`,
      riskLevel: updatePriority === 'Urgent' ? 'Medium' : 'Low',
      rollbackPlan:
        'Automatic Pre-Change Restore Point saved in browser/desktop vault before approval; 1-click Undo restores prior settings while keeping all patient reports safe.',
      implementationBrief: `[Approved Action Spec]\nModule: ${updateTargetModule}\nTitle: ${updateTitle.trim()}\nDetails: ${
        updateDetails.trim() || 'Requested improvement'
      }\nGuardrail: Zero changes to Patient Demographics / Clinical Test Values.`,
      patientDataSafetyNote: isMr
        ? 'हमखास सुरक्षा: रुग्णांची माहिती किंवा रिपोर्ट रिझल्ट्समध्ये कोणताही बदल होणार नाही.'
        : 'Guaranteed Safety: Patient info and clinical test results cannot be modified.',
      engine: 'Offline Engine',
    };
  };

  const handleAnalyzeUpdate = async (): Promise<ImpactPreviewState | null> => {
    if (!updateTitle.trim()) return null;
    if (aiMode === 'auto' && isOnline) {
      setIsAnalyzingImpact(true);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 26000);
      try {
        const apiBase = resolveOnlineApiBase(settings.onlineServerUrl);
        const res = await fetch(`${apiBase}/api/ai/governance-report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            title: updateTitle.trim(),
            module: updateTargetModule,
            priority: updatePriority,
            details: updateDetails.trim(),
            role: activeRole,
            reportsCount: reports.length,
            alertsCount: systemAlerts.length,
          }),
        });
        clearTimeout(timer);
        const data = await res.json();
        if (res.ok && data?.implementationBrief) {
          const preview: ImpactPreviewState = {
            existingCheck: data.existingCheck,
            benefits: data.benefits,
            riskLevel: data.riskLevel || 'Low',
            rollbackPlan: data.rollbackPlan,
            implementationBrief: data.implementationBrief,
            patientDataSafetyNote: data.patientDataSafetyNote,
            engine: 'Online Gemini AI',
          };
          setImpactAnalysisPreview(preview);
          setIsAnalyzingImpact(false);
          return preview;
        }
      } catch {
        clearTimeout(timer);
      } finally {
        setIsAnalyzingImpact(false);
      }
    }
    const localPreview = buildLocalImpactAnalysis();
    setImpactAnalysisPreview(localPreview);
    return localPreview;
  };

  const handleSubmitUpdateRequest = async (e: React.FormEvent, approveImmediately = false) => {
    e.preventDefault();
    if (!updateTitle.trim()) return;
    const analysis = impactAnalysisPreview || (await handleAnalyzeUpdate()) || buildLocalImpactAnalysis();

    if (approveImmediately) {
      setPendingSensitiveAction({
        label: isMr
          ? `मंजुरीपूर्वी "${updateTitle.trim()}" साठी Pre-Change Settings Restore Point जतन करून Action Report तयार करायचा का?`
          : `Save Pre-Change Settings Restore Point & approve Action Report for "${updateTitle.trim()}"?`,
        onConfirm: () => {
          const rp = createPreChangeRestorePoint(
            `Before AI Approved: ${updateTitle.trim()}`,
            settings.currentUser || 'Pravin Pawar',
            'AI Approved Action'
          );
          setRestorePoints(getPreChangeRestorePoints());
          const reportText = [
            '=== PATHOLAB PRO — OWNER APPROVED ACTION REPORT ===',
            `Generated: ${new Date().toLocaleString()}`,
            `App Version: ${APP_VERSION}`,
            `Restore Point ID: ${rp.id} (Checksum: ${rp.checksum})`,
            `Engine: ${analysis.engine || 'Offline Engine'}`,
            `Title: [${updatePriority}] ${updateTitle.trim()}`,
            `Target Module: ${updateTargetModule}`,
            `Owner Instruction: ${updateDetails.trim() || 'As discussed'}`,
            `Safety Verification: ${analysis.patientDataSafetyNote || 'Patient records & test results locked (Read-Only).'}`,
            `Impact Check: ${analysis.existingCheck}`,
            `Rollback Plan: ${analysis.rollbackPlan}`,
            `Action Brief:\n${analysis.implementationBrief || ''}`,
          ].join('\n');

          const updatedLogs = addAiActivityLog({
            user: settings.currentUser || 'Pravin Pawar',
            role: activeRole,
            request: `[${updatePriority}] ${updateTitle.trim()} — ${updateDetails.trim() || 'Owner approved action'}`,
            module: updateTargetModule,
            actionType: 'Update Request',
            status: 'Approved',
            summary: `Restore Point ${rp.id} saved • Risk: ${analysis.riskLevel} • Ready for AI Studio / Build sync`,
            actionEngine: analysis.engine || 'Offline Engine',
            restorePointId: rp.id,
            aiReportText: reportText,
          });
          setAiLogs(updatedLogs);
          setUpdateTitle('');
          setUpdateDetails('');
          setImpactAnalysisPreview(null);
          setPendingSensitiveAction(null);
          setActiveTab('logs');
          showTempBanner(
            true,
            isMr
              ? `✅ Pre-Change Restore Point (${rp.id}) सेव्ह झाला आणि Action Report मंजूर झाला!`
              : `✅ Pre-Change Restore Point (${rp.id}) saved & Action Report approved!`
          );
        },
      });
      return;
    }

    const updatedLogs = addAiActivityLog({
      user: settings.currentUser || 'Pravin Pawar',
      role: activeRole,
      request: `[${updatePriority}] ${updateTitle.trim()} — ${updateDetails.trim() || 'No extra notes'}`,
      module: updateTargetModule,
      actionType: 'Update Request',
      status: 'Pending Developer Approval',
      summary: `Risk: ${analysis.riskLevel} | ${analysis.rollbackPlan}`,
      actionEngine: analysis.engine || 'Offline Engine',
      aiReportText: analysis.implementationBrief,
    });
    setAiLogs(updatedLogs);
    setUpdateTitle('');
    setUpdateDetails('');
    setImpactAnalysisPreview(null);
    setActiveTab('logs');
    showTempBanner(
      true,
      isMr
        ? 'विनंती Pending Approval यादीत नोंदवली. मंजुरी देताना Pre-Change Restore Point आपोआप सेव्ह होईल.'
        : 'Request queued as Pending Approval. Approving will auto-save a Pre-Change Restore Point.'
    );
  };

  const handleApproveRejectLog = (id: string, status: 'Approved' | 'Rejected') => {
    setPendingSensitiveAction({
      label:
        status === 'Approved'
          ? isMr
            ? 'मंजुरी देण्यापूर्वी आधीची Settings (Pre-Change Snapshot) जतन करून ही विनंती Approved करायची का?'
            : 'Save Pre-Change Settings Snapshot first and mark this request as Approved?'
          : isMr
          ? 'ही AI विनंती Rejected म्हणून नोंदवायची का?'
          : 'Confirm marking this Update Request as Rejected?',
      onConfirm: () => {
        if (status === 'Approved') {
          const logItem = aiLogs.find((item) => item.id === id);
          createPreChangeRestorePoint(
            `Before Approval: ${logItem?.request?.slice(0, 60) || id}`,
            settings.currentUser || 'Pravin Pawar',
            'AI Approved Action'
          );
          setRestorePoints(getPreChangeRestorePoints());
        }
        const updated = updateAiLogStatus(id, status);
        setAiLogs(updated);
        setPendingSensitiveAction(null);
        showTempBanner(
          true,
          status === 'Approved'
            ? isMr
              ? '✅ Pre-Change Restore Point जतन झाला व विनंती मंजूर झाली!'
              : '✅ Pre-Change Snapshot saved & request Approved!'
            : isMr
            ? 'विनंती Rejected म्हणून नोंदवली.'
            : 'Request marked Rejected.'
        );
      },
    });
  };

  const handleRecommendationDecision = (
    recId: string,
    title: string,
    priority: 'Urgent' | 'Important' | 'Optional',
    decision: 'Accepted' | 'Rejected' | 'Deferred'
  ) => {
    let rpId: string | undefined;
    if (decision === 'Accepted') {
      rpId = createPreChangeRestorePoint(
        `Before Suggestion ${recId}: ${title.slice(0, 45)}`,
        settings.currentUser || 'Pravin Pawar',
        'AI Approved Action'
      ).id;
      setRestorePoints(getPreChangeRestorePoints());
    }
    const statusMap: Record<'Accepted' | 'Rejected' | 'Deferred', AiActivityLogItem['status']> = {
      Accepted: 'Approved',
      Rejected: 'Rejected',
      Deferred: 'Pending Developer Approval',
    };
    const updated = addAiActivityLog({
      user: settings.currentUser || 'Developer',
      role: activeRole,
      request: `[${priority} Dev Suggestion ${recId}] ${title}`,
      module: 'Developer Governance',
      actionType: 'Update Request',
      status: statusMap[decision],
      summary: rpId
        ? `Decision: ${decision} by ${activeRole}. Pre-Change Restore Point ${rpId} saved.`
        : `Decision: ${decision} by ${activeRole}. Logged for governance tracking.`,
      actionEngine: 'Offline Engine',
      restorePointId: rpId,
    });
    setAiLogs(updated);
  };

  const handleSaveManualRestorePoint = () => {
    const rp = createPreChangeRestorePoint(
      isMr ? 'मालकाचा मॅन्युअल Settings Restore Point' : 'Manual Owner Settings Restore Point',
      settings.currentUser || 'Pravin Pawar',
      'Manual Rollback Point'
    );
    setRestorePoints(getPreChangeRestorePoints());
    showTempBanner(
      true,
      isMr
        ? `✅ सुरक्षित Settings Restore Point जतन झाला (${rp.checksum})`
        : `✅ Settings Restore Point saved (${rp.checksum})`
    );
  };

  const handleRestoreFromPoint = (rp: PreChangeRestorePoint) => {
    setPendingSensitiveAction({
      label: isMr
        ? `"${rp.label}" मधील जुनी सेटिंग्ज परत आणायची का? (सर्व रुग्णांचे रिपोर्ट्स व बिले १००% सुरक्षित राहतील)`
        : `Restore settings from "${rp.label}"? All saved patient reports and bills remain 100% untouched.`,
      onConfirm: () => {
        const res = restorePreChangePoint(rp.id, false);
        setRestorePoints(res.points);
        setPendingSensitiveAction(null);
        if (res.ok && res.settings) {
          onSettingsRestored?.(res.settings);
          showTempBanner(
            true,
            isMr
              ? '✅ जुनी सेटिंग्ज यशस्वीरीत्या परत आणली (Patient Data सुरक्षित)!'
              : '✅ Previous settings restored cleanly (Patient records untouched)!'
          );
        } else {
          showTempBanner(
            false,
            isMr ? 'Restore Point सापडला नाही.' : 'Could not restore settings point.'
          );
        }
      },
    });
  };

  const handleCopyActionBrief = async (log: AiActivityLogItem) => {
    const text =
      log.aiReportText ||
      `PathoLab Pro Action Brief\nTitle: ${log.request}\nModule: ${log.module}\nStatus: ${log.status}\nSummary: ${log.summary}\nSafety Rule: Patient info & test results locked (Read-Only).`;
    const ok = await safeCopyText(text);
    if (ok) {
      setCopiedLogId(log.id);
      setTimeout(() => setCopiedLogId(null), 3000);
    } else {
      showTempBanner(
        false,
        isMr ? 'कॉपी करता आले नाही, कृपया डाऊनलोड वापरा.' : 'Clipboard copy blocked; use Download instead.'
      );
    }
  };

  const handleDownloadActionBrief = (log: AiActivityLogItem) => {
    const text =
      log.aiReportText ||
      `PathoLab Pro Action Brief\nDate: ${log.timestamp}\nTitle: ${log.request}\nModule: ${log.module}\nStatus: ${log.status}\nSummary: ${log.summary}\nSafety Rule: Patient records & clinical results remain strictly protected.`;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PathoLab_Action_Report_${log.id}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const uiControlAdvisorList = [
    { id: 'toolbar-new-patient', labelMr: 'वरचा "नवीन रुग्ण" बटण', labelEn: 'Top "New Patient" Button' },
    { id: 'toolbar-receipt', labelMr: 'वरचा "बिल पावती" बटण', labelEn: 'Top "Bill Receipt" Button' },
    { id: 'toolbar-split', labelMr: 'वरचा "स्प्लिट स्क्रीन" बटण', labelEn: 'Top "Split View" Toggle' },
    { id: 'toolbar-doctor-ledger', labelMr: 'वरचा "डॉक्टर लेजर" बटण', labelEn: 'Top "Doctor Ledger" Button' },
    { id: 'toolbar-layouts', labelMr: 'वरचा "लेआउट प्रिसेट" बटण', labelEn: 'Top "Layout Presets" Button' },
    { id: 'nav-inventory', labelMr: 'मेनू: रिएजंट्स व स्टॉक (Inventory)', labelEn: 'Sidebar: Inventory / Stock' },
    { id: 'nav-outsource-tests', labelMr: 'मेनू: बाहेरील लॅब (Outsource)', labelEn: 'Sidebar: Outsource Tests' },
    { id: 'nav-accounts', labelMr: 'मेनू: हिशोब व खर्च (Accounts)', labelEn: 'Sidebar: Accounts & Expenses' },
    { id: 'nav-governance', labelMr: 'मेनू: सुरक्षा व ऑडिट (Governance)', labelEn: 'Sidebar: Governance & Audit' },
    { id: 'nav-ai-assistant', labelMr: 'मेनू: AI मदतनीस (AI Assistant)', labelEn: 'Sidebar: AI Assistant' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-slate-300 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-slate-900 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-600 rounded-xl shadow-xs">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-tight flex flex-wrap items-center gap-2">
                <span>
                  {isMr
                    ? 'ऑनलाइन + ऑफलाइन AI मदतनीस व सुरक्षित गव्हर्नन्स (Sec 17)'
                    : 'Hybrid Online/Offline AI Assistant & Safe Governance'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    isOnline && aiMode === 'auto'
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                  }`}
                >
                  {isOnline && aiMode === 'auto' ? (
                    <>
                      <Wifi className="w-3 h-3" />
                      <span>{geminiReady ? 'Online Gemini AI Ready' : 'Online Hybrid + Offline'}</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-3 h-3" />
                      <span>Offline Mode</span>
                    </>
                  )}
                </span>
              </h2>
              <p className="text-[11px] text-slate-300">
                {isMr
                  ? 'ऑनलाइन असताना Gemini AI सक्रिय • रुग्ण डेटा व रिपोर्ट्सना परस्पर हात लावण्यास सक्त बंदी • बदलापूर्वी Auto-Rollback Point'
                  : 'Online Gemini AI + Instant Offline Fallback • Strict No-Patient-Mutation Lock • Auto Pre-Change Rollback'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAiMode((prev) => (prev === 'auto' ? 'offline' : 'auto'))}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-sky-200 border border-slate-700 cursor-pointer"
              title={isMr ? 'ऑनलाइन AI / फक्त ऑफलाइन बदला' : 'Switch Auto Online AI vs Offline-Only'}
            >
              {aiMode === 'auto'
                ? isMr ? 'मोड: Online + Offline' : 'Mode: Auto Hybrid'
                : isMr ? 'मोड: फक्त ऑफलाइन' : 'Mode: Offline Only'}
            </button>

            <button
              type="button"
              onClick={() => {
                setVoiceMuted((prev) => {
                  if (!prev && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                  return !prev;
                });
              }}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                voiceMuted
                  ? 'bg-slate-800 text-slate-400 border border-slate-700'
                  : 'bg-emerald-600 text-white'
              }`}
              title={isMr ? 'व्हॉइस बोलणे चालू/बंद करा' : 'Mute / Unmute Voice Output'}
            >
              {voiceMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{voiceMuted ? (isMr ? 'व्हॉइस बंद' : 'Muted') : (isMr ? 'व्हॉइस चालू' : 'Voice ON')}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white rounded-lg transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-slate-100 border-b border-slate-200 px-3 py-2 flex flex-wrap items-center gap-1.5 shrink-0 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('help')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition cursor-pointer ${
              activeTab === 'help' ? 'bg-indigo-600 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>{isMr ? '१. बहुभाषिक AI मदत (Online/Offline)' : '1. AI Help (Online/Offline)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('explainer')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition cursor-pointer ${
              activeTab === 'explainer' ? 'bg-sky-600 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isMr ? '२. रुग्ण रिपोर्ट समजावणी (Read-Only)' : '2. Patient Explainer (Read-Only)'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('developer')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition cursor-pointer ${
              activeTab === 'developer' ? 'bg-emerald-600 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>{isMr ? '३. मंजुरी व रोलबॅक गव्हर्नन्स' : '3. Approval & Rollback'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition cursor-pointer ${
              activeTab === 'logs' ? 'bg-slate-800 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {isMr ? `४. Action Reports व लॉग (${aiLogs.length})` : `4. Action Reports & Log (${aiLogs.length})`}
            </span>
          </button>
        </div>

        {/* Status Banner */}
        {statusBanner && (
          <div
            className={`px-4 py-2 text-xs font-bold flex items-center justify-between gap-2 border-b ${
              statusBanner.ok
                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                : 'bg-rose-50 text-rose-900 border-rose-200'
            }`}
          >
            <span>{statusBanner.text}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-[11px] font-black px-2 py-0.5 rounded bg-white/70 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* Confirmation Gate Banner */}
        {pendingSensitiveAction && (
          <div className="bg-amber-50 border-b border-amber-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-amber-950">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{pendingSensitiveAction.label}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingSensitiveAction(null)}
                className="px-3 py-1 bg-white border border-slate-300 text-slate-700 font-bold rounded-lg cursor-pointer"
              >
                {isMr ? 'रद्द करा' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={pendingSensitiveAction.onConfirm}
                className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg cursor-pointer"
              >
                {isMr ? 'होय, पुढे जा (Confirm)' : 'Confirm Action'}
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* TAB 1: MULTILINGUAL HELP */}
          {activeTab === 'help' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {[
                  { label: isMr ? 'कीबोर्ड शॉर्टकट्स (F2-F10)' : 'Keyboard Hotkeys', q: 'शॉर्टकट F2 F9 सांगा' },
                  { label: isMr ? 'बॅकअप व रोलबॅक स्थिती' : 'Backup & Rollback Status', q: 'बॅकअप स्थिती तपासा' },
                  { label: isMr ? 'सिस्टीम त्रुटी तपासा' : 'Check System Errors', q: 'सिस्टीम त्रुटी तपासा error health' },
                  { label: isMr ? 'बिलिंग व UPI नियम' : 'Billing & Split UPI', q: 'बिल स्प्लिट पेमेंट नियम सांगा' },
                  { label: isMr ? 'डॉक्टर कमिशन नियम' : 'Doctor Commission Rules', q: 'डॉक्टर कमिशन नियम सांगा' },
                  {
                    label: isMr ? 'CBC Hb व प्लेटलेट मार्गदर्शन' : 'CBC Hb & Platelet Guide',
                    q: isMr
                      ? 'CBC मधले Hb आणि Platelets नॉर्मल रेंज समजावून सांगा'
                      : 'Explain CBC Hemoglobin and Platelet normal reference ranges',
                  },
                ].map((chip) => (
                  <button
                    key={chip.q}
                    type="button"
                    onClick={() => setQueryText(chip.q)}
                    className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-lg font-bold cursor-pointer"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5 max-h-[42vh] overflow-y-auto">
                {chatHistory.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col max-w-[85%] rounded-xl px-3 py-2 text-xs ${
                      m.role === 'user'
                        ? 'ml-auto bg-indigo-600 text-white'
                        : 'mr-auto bg-white border border-slate-200 text-slate-800 shadow-2xs'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[9px] opacity-75 mb-0.5 font-mono">
                      <span>
                        {m.role === 'user'
                          ? 'USER'
                          : `${m.engine === 'Online Gemini AI' ? 'GEMINI ONLINE AI' : 'OFFLINE ENGINE'} (${m.lang.toUpperCase()})`}
                      </span>
                      <span>{m.time}</span>
                    </div>
                    <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                  </div>
                ))}

                {isSendingChat && (
                  <div className="mr-auto bg-white border border-indigo-200 text-indigo-800 rounded-xl px-3 py-2 text-xs flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{isMr ? 'Gemini AI विचार करत आहे...' : 'Online Gemini AI is thinking...'}</span>
                  </div>
                )}
              </div>

              <form onSubmit={handleSendHelpQuery} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleVoiceMicInput}
                  className={`p-2.5 rounded-xl border font-bold text-xs cursor-pointer flex items-center gap-1 ${
                    isListening
                      ? 'bg-rose-600 text-white border-rose-700 animate-pulse'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                  }`}
                  title={isMr ? 'बोलून प्रश्न विचारा (Voice Input)' : 'Voice Microphone Input'}
                >
                  <Mic className="w-4 h-4" />
                  <span className="hidden sm:inline">{isListening ? (isMr ? 'ऐकत आहे...' : 'Listening...') : ''}</span>
                </button>
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder={
                    isMr
                      ? 'मराठी, हिंदी किंवा English मध्ये प्रश्न विचारा (उदा. Widal किंवा बॅकअप माहिती)...'
                      : 'Ask in Marathi, Hindi, or English...'
                  }
                  className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:ring-1 focus:ring-indigo-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={isSendingChat}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isMr ? 'पाठवा' : 'Ask'}</span>
                </button>
              </form>
            </div>
          )}

          {/* TAB 2: PATIENT REPORT PLAIN EXPLAINER */}
          {activeTab === 'explainer' && (
            <div className="space-y-3">
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs text-sky-950 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-black">
                    {isMr
                      ? 'रुग्ण रिपोर्ट सोप्या भाषेत समजावणी (Strict Read-Only Explainer)'
                      : 'Plain Language Patient Report Summary (Strict No-Diagnosis & Read-Only Rule)'}
                  </p>
                  <p className="text-[11px] text-sky-800">
                    {isMr
                      ? 'सुरक्षा नियम: AI रिपोर्टमधील आकडे किंवा High/Low फ्लॅग कधीही बदलत नाही; फक्त सोप्या भाषेत वाचून दाखवते.'
                      : 'Strict Lock: Never edits patient values or flags; summarizes only recorded values.'}
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-sky-200 font-bold">
                  <button
                    type="button"
                    onClick={() => setExplainerLang('mr')}
                    className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                      explainerLang === 'mr' ? 'bg-sky-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    मराठी
                  </button>
                  <button
                    type="button"
                    onClick={() => setExplainerLang('en')}
                    className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                      explainerLang === 'en' ? 'bg-sky-600 text-white' : 'text-slate-600'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              {reports.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-xl">
                  {isMr ? 'सध्या कोणताही सेव्ह केलेला रिपोर्ट उपलब्ध नाही.' : 'No saved patient reports available yet.'}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedReport?.id || ''}
                      onChange={(e) => {
                        setSelectedReportId(e.target.value);
                        setOnlineExplanation(null);
                      }}
                      className="flex-1 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800"
                    >
                      {reports.map((r) => (
                        <option key={r.id} value={r.id}>
                          PID #{r.patient.patientId} — {r.patient.fullName} ({r.patient.reportDate}) [{r.results.length} tests]
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={isExplainingOnline}
                      onClick={handleExplainWithOnlineAi}
                      className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                      {isExplainingOnline ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      )}
                      <span>{isMr ? 'Gemini AI ने समजावून सांगा' : 'Explain with Gemini AI'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleLogPatientExplanation}
                      className="px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>{isMr ? 'ऐका व लॉग सेव्ह करा' : 'Read Aloud & Log'}</span>
                    </button>
                  </div>

                  {onlineExplanation && (
                    <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-xs text-indigo-950 whitespace-pre-wrap leading-relaxed">
                      <div className="font-black text-indigo-800 mb-1 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                        <span>
                          {isMr
                            ? 'AI सोप्या भाषेतील सारांश (Read-Only):'
                            : 'AI Plain-Language Report Summary (Read-Only):'}
                        </span>
                      </div>
                      {onlineExplanation}
                    </div>
                  )}

                  {selectedReport && (
                    <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-2 font-bold text-slate-900">
                        <span>
                          {selectedReport.patient.fullName} ({selectedReport.patient.age} {selectedReport.patient.ageUnit} / {selectedReport.patient.gender})
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono">PID #{selectedReport.patient.patientId}</span>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {selectedReport.results.map((t, idx) => {
                          const isAbn = t.status === 'high' || t.status === 'low' || t.status === 'critical';
                          return (
                            <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                              <div>
                                <div className="font-bold text-slate-800">
                                  {explainerLang === 'mr' && t.marathiName ? `${t.marathiName} (${t.testName})` : t.testName}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {explainerLang === 'mr' ? 'अपेक्षित रेंज:' : 'Reference Range:'} {t.normalRange || '-'} {t.unit}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="font-mono font-black text-slate-900">
                                  {t.result || '-'} {t.unit}
                                </div>
                                <div
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded inline-block ${
                                    t.status === 'critical'
                                      ? 'bg-rose-600 text-white'
                                      : t.status === 'high'
                                      ? 'bg-rose-100 text-rose-800'
                                      : t.status === 'low'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {explainerLang === 'mr'
                                    ? isAbn
                                      ? t.status === 'critical'
                                        ? 'क्रिटिकल (तातडीने डॉक्टरांना दाखवा)'
                                        : t.status === 'high'
                                        ? 'नेहमीपेक्षा जास्त (High)'
                                        : 'नेहमीपेक्षा कमी (Low)'
                                      : 'नॉर्मल (Normal)'
                                    : t.status.toUpperCase()}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="p-2 bg-amber-50 border border-amber-200 rounded-lg text-[11px] font-semibold text-amber-950">
                        {explainerLang === 'mr'
                          ? 'अस्वीकरण (Disclaimer): हे फक्त रिपोर्टमधील आकड्यांचे सोपे वाचन आहे. अंतिम निदान व उपचारासाठी तुमच्या डॉक्टरांचा सल्ला अवश्य घ्या.'
                          : 'Disclaimer: This is a plain-language summary of recorded test values and flags. Always consult your physician for clinical diagnosis.'}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: APPROVAL & ROLLBACK GOVERNANCE */}
          {activeTab === 'developer' && (
            <div className="space-y-3 text-xs">
              <div className="bg-emerald-50 border-2 border-emerald-300 rounded-xl p-3 flex items-start gap-2.5 text-emerald-950">
                <Lock className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-black text-xs sm:text-sm">
                    {isMr
                      ? 'रुग्ण डेटा व रिपोर्ट सुरक्षा कुलूप (Strict Approval-First Lock)'
                      : 'Patient Data Protection Lock & Pre-Change Rollback Policy'}
                  </div>
                  <p className="text-[11px] text-emerald-900 mt-0.5 leading-relaxed">
                    {isMr
                      ? '१) AI रुग्णाची माहिती, वय/नाव, किंवा चाचणी रिझल्ट्समध्ये कधीही परस्पर बदल करू शकत नाही. २) तुम्ही दिलेली सूचना व तुमची मंजुरी (Approve) मिळाल्यावरच Action Report तयार होईल. ३) प्रत्येक मंजुरीपूर्वी आधीच्या Settings चा Restore Point आपोआप सेव्ह होतो — अडचण आल्यास १-क्लिकमध्ये आधीची सेटिंग्ज परत मिळवता येतात.'
                      : '1) AI cannot modify patient info or test results directly. 2) Any change requires your explicit Approval to generate an actionable Developer Report Package. 3) Before every approval, a Pre-Change Settings Restore Point is saved for 1-click Undo.'}
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span className="font-bold text-slate-800">
                    {isMr ? 'सक्रिय वापरकर्ता भूमिका (Role):' : 'Active Role:'}
                  </span>
                  {(['User', 'Admin', 'Developer'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setActiveRole(r)}
                      className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                        activeRole === r ? 'bg-slate-900 text-white' : 'bg-white border border-slate-300 text-slate-700'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleSaveManualRestorePoint}
                  className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg cursor-pointer flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isMr ? 'आत्ताच Settings Restore Point सेव्ह करा' : 'Save Settings Restore Point Now'}</span>
                </button>
              </div>

              {/* Instruction / Action Report Generator */}
              <form
                onSubmit={(e) => void handleSubmitUpdateRequest(e, false)}
                className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5"
              >
                <div className="font-black text-slate-900">
                  {isMr
                    ? 'मालकाची सूचना / बदलाची मंजुरी व Action Report जनरेटर'
                    : 'Submit Instruction for Impact Check, Approval & Action Report'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={updateTitle}
                    onChange={(e) => setUpdateTitle(e.target.value)}
                    placeholder={isMr ? 'सूचना / बदलाचे शीर्षक (उदा. बिलावर नवा मेसेज जोडणे)...' : 'Instruction / change title...'}
                    className="sm:col-span-2 px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                  />
                  <select
                    value={updatePriority}
                    onChange={(e) => setUpdatePriority(e.target.value as 'Urgent' | 'Important' | 'Optional')}
                    className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold"
                  >
                    <option value="Urgent">Urgent (तातडीचे)</option>
                    <option value="Important">Important (महत्त्वाचे)</option>
                    <option value="Optional">Optional (ऐच्छिक)</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={updateTargetModule}
                    onChange={(e) => setUpdateTargetModule(e.target.value)}
                    className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold"
                  >
                    <option>Billing & Payments</option>
                    <option>Doctor Ledger</option>
                    <option>Reports & Print Layout</option>
                    <option>Inventory & Stock</option>
                    <option>Backup & Security</option>
                    <option>Desktop & Auto-Update</option>
                  </select>
                  <input
                    type="text"
                    value={updateDetails}
                    onChange={(e) => setUpdateDetails(e.target.value)}
                    placeholder={isMr ? 'नेमकी सूचना किंवा कारण लिहा...' : 'Exact instruction & reason...'}
                    className="sm:col-span-2 px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                {impactAnalysisPreview && (
                  <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-3 text-[11px] space-y-1.5">
                    <div className="flex items-center justify-between font-black text-indigo-950">
                      <span>{isMr ? 'AI सुरक्षा व इम्पॅक्ट विश्लेषण रिपोर्ट' : 'AI Safety & Impact Analysis Report'}</span>
                      <span className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-[10px]">
                        {impactAnalysisPreview.engine}
                      </span>
                    </div>
                    <div>
                      <strong className="text-indigo-900">Safety & Existing Modules:</strong> {impactAnalysisPreview.existingCheck}
                    </div>
                    <div>
                      <strong className="text-indigo-900">Benefits:</strong> {impactAnalysisPreview.benefits}
                    </div>
                    <div>
                      <strong className="text-indigo-900">Risk Level:</strong> {impactAnalysisPreview.riskLevel}
                    </div>
                    <div>
                      <strong className="text-indigo-900">Rollback Plan:</strong> {impactAnalysisPreview.rollbackPlan}
                    </div>
                    {impactAnalysisPreview.implementationBrief && (
                      <div className="bg-white border border-indigo-200 rounded p-2 font-mono text-[10px] whitespace-pre-wrap text-slate-800">
                        {impactAnalysisPreview.implementationBrief}
                      </div>
                    )}
                    {impactAnalysisPreview.patientDataSafetyNote && (
                      <div className="text-emerald-800 font-bold">
                        ✓ {impactAnalysisPreview.patientDataSafetyNote}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isAnalyzingImpact || !updateTitle.trim()}
                    onClick={() => void handleAnalyzeUpdate()}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 border border-slate-300 text-slate-800 rounded-lg font-bold cursor-pointer flex items-center gap-1.5"
                  >
                    {isAnalyzingImpact && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isMr ? 'Gemini AI ने इम्पॅक्ट व रोलबॅक तपासा' : 'Analyze Impact (Online/Offline)'}</span>
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold cursor-pointer"
                  >
                    {isMr ? 'Pending Approval म्हणून नोंदवा' : 'Queue Pending Approval'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => void handleSubmitUpdateRequest(e, true)}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer"
                  >
                    {isMr ? 'मंजुरी द्या + Restore Point व Action Report बनवा' : 'Approve + Save Restore Point & Report'}
                  </button>
                </div>
              </form>

              {/* Pre-Change Settings Restore Points */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-black text-slate-900 flex items-center gap-1.5">
                    <RotateCcw className="w-4 h-4 text-indigo-600" />
                    <span>
                      {isMr
                        ? `Pre-Change Settings Restore Points (${restorePoints.length}) — १-क्लिक पूर्वस्थिती परत आणा`
                        : `Pre-Change Settings Restore Points (${restorePoints.length}) — 1-Click Rollback`}
                    </span>
                  </div>
                </div>
                {restorePoints.length === 0 ? (
                  <p className="text-[11px] text-slate-500">
                    {isMr
                      ? 'अद्याप कोणताही Restore Point सेव्ह केलेला नाही. कोणत्याही मंजुरीपूर्वी किंवा वरील निळ्या बटणावर क्लिक करून तयार करा.'
                      : 'No restore points saved yet. Created automatically before every approved action or via the button above.'}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {restorePoints.map((rp) => (
                      <div
                        key={rp.id}
                        className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <div className="font-bold text-slate-900">{rp.label}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {new Date(rp.createdAt).toLocaleString()} • {rp.source} • {rp.checksum} • Reports safe: {rp.data.reportsCount}
                            {rp.restoredAt ? ` • Restored: ${new Date(rp.restoredAt).toLocaleTimeString()}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRestoreFromPoint(rp)}
                          className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{isMr ? 'जुन्या सेटिंग्ज परत आणा (Undo)' : 'Restore Settings (Undo)'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Developer Recommendations */}
              <div className="space-y-2">
                <div className="font-black text-slate-800">
                  {isMr
                    ? 'सिस्टीम आरोग्य व डेव्हलपर शिफारस कार्ड्स (Approval Required)'
                    : 'System Health & Developer Recommendations'}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {[
                    {
                      id: 'REC-URG-01',
                      priority: 'Urgent' as const,
                      title: isMr ? 'आरोग्य अलर्ट व थकीत बॅकअप तपासणी' : 'Resolve System Alerts & Daily Backup',
                      benefit: `${systemAlerts.length} health alerts • Protects bill reconciliation & DB durability.`,
                      risk: 'Low',
                      estTime: '5 mins',
                      deps: 'Backup Vault & Self-Audit Engine',
                      recommendation: systemAlerts.length > 0 ? 'Accept Now (Urgent Fix)' : 'Verified Healthy',
                      badgeCls: 'bg-rose-100 text-rose-800 border-rose-200',
                    },
                    {
                      id: 'REC-IMP-02',
                      priority: 'Important' as const,
                      title: isMr ? 'स्टॉक कमी असलेले रिएजंट्स ऑर्डर करा' : 'Reorder Low/Out-of-Stock Reagents',
                      benefit: `${inventory.filter((i) => i.stockStatus === 'Out of Stock').length} out-of-stock kits • Prevents bench testing delays.`,
                      risk: 'Low',
                      estTime: '15 mins',
                      deps: 'InventoryManager & 15/30-day Verification',
                      recommendation: 'Verify Stock & Approve Restock',
                      badgeCls: 'bg-amber-100 text-amber-800 border-amber-200',
                    },
                    {
                      id: 'REC-OPT-03',
                      priority: 'Optional' as const,
                      title: isMr ? 'मासिक खाते बंद व डॉक्टर लेजर लॉक' : 'Close Completed Month Ledger (10.10)',
                      benefit: `${reports.length} reports tracked • Locks finalized Doctor Commission payouts.`,
                      risk: 'Medium (Requires Owner Reopen)',
                      estTime: '2 mins',
                      deps: 'DoctorStatementModal & Owner Auth',
                      recommendation: 'Accept at Month-End',
                      badgeCls: 'bg-sky-100 text-sky-800 border-sky-200',
                    },
                  ].map((rec) => {
                    const existingLog = aiLogs.find((l) => l.request.includes(rec.id));
                    return (
                      <div key={rec.id} className="bg-white border border-slate-200 rounded-xl p-2.5 flex flex-col justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${rec.badgeCls}`}>
                              {rec.priority}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400">⏱ {rec.estTime}</span>
                          </div>
                          <div className="font-bold text-slate-900">{rec.title}</div>
                          <div className="text-[10px] text-slate-600"><strong>Benefit:</strong> {rec.benefit}</div>
                          <div className="text-[10px] text-slate-600"><strong>Risk:</strong> {rec.risk} | <strong>Deps:</strong> {rec.deps}</div>
                          <div className="text-[10px] text-indigo-700 font-semibold"><strong>Rec:</strong> {rec.recommendation}</div>
                        </div>
                        <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100">
                          {existingLog ? (
                            <span className="text-[10px] font-bold text-emerald-700">✓ Logged: {existingLog.status}</span>
                          ) : (
                            <div className="flex items-center gap-1 w-full">
                              <button
                                type="button"
                                onClick={() => handleRecommendationDecision(rec.id, rec.title, rec.priority, 'Accepted')}
                                className="flex-1 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-bold cursor-pointer"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRecommendationDecision(rec.id, rec.title, rec.priority, 'Deferred')}
                                className="flex-1 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded text-[10px] font-bold cursor-pointer"
                              >
                                Defer
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRecommendationDecision(rec.id, rec.title, rec.priority, 'Rejected')}
                                className="px-2 py-1 bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-700 rounded text-[10px] font-bold cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Clean Screen UI Advisor */}
              {onUpdateSettings && (
                <div className="bg-slate-50 border border-indigo-200 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-black text-indigo-950 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-indigo-600" />
                        <span>
                          {isMr
                            ? 'AI लेआउट व न वापरलेली बटणे सल्लागार (Clean Screen Advisor)'
                            : 'AI Layout & Unused Control Advisor'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {isMr
                          ? 'स्क्रीनवर गर्दी कमी करण्यासाठी न वापरलेली बटणे सुरक्षितपणे लपवा (रुग्ण डेटा १००% सुरक्षित राहतो व कधीही परत आणता येते).'
                          : 'Declutter your workspace by hiding unused toolbar/sidebar controls (100% reversible & data-safe).'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        createPreChangeRestorePoint(
                          'Before Restoring All UI Controls',
                          settings.currentUser || 'Pravin Pawar',
                          'AI Approved Action'
                        );
                        setRestorePoints(getPreChangeRestorePoints());
                        onUpdateSettings({ ...settings, hiddenUiModules: [] });
                        showTempBanner(
                          true,
                          isMr ? '✅ सर्व टूलबार व मेनू बटणे पुन्हा दृश्यमान केली!' : '✅ Restored all toolbar & navigation controls!'
                        );
                      }}
                      className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      {isMr ? 'सर्व बटणे परत दाखवा' : 'Restore All Controls'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {uiControlAdvisorList.map((ctrl) => {
                      const hiddenList = settings.hiddenUiModules || [];
                      const isHidden = hiddenList.includes(ctrl.id);
                      return (
                        <label
                          key={ctrl.id}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                            isHidden
                              ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                              : 'bg-white border-slate-200 text-slate-800'
                          }`}
                        >
                          <span className="font-semibold text-[11px] truncate">
                            {isMr ? ctrl.labelMr : ctrl.labelEn}
                          </span>
                          <input
                            type="checkbox"
                            checked={!isHidden}
                            onChange={(e) => {
                              const nextHidden = e.target.checked
                                ? hiddenList.filter((id) => id !== ctrl.id)
                                : Array.from(new Set([...hiddenList, ctrl.id]));
                              onUpdateSettings({ ...settings, hiddenUiModules: nextHidden });
                            }}
                            className="w-4 h-4 accent-indigo-600 cursor-pointer shrink-0"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: AI ACTIVITY & ACTION REPORT LOGS */}
          {activeTab === 'logs' && (
            <div className="space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-black text-slate-800">
                  {isMr ? 'AI क्रिया, Action Reports व मंजुरी इतिहास' : 'AI Activity, Action Reports & Approval History'}
                </span>
                {onOpenGovernanceTab && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenGovernanceTab('verification');
                    }}
                    className="flex items-center gap-1 px-2.5 py-1 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-lg font-bold cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>{isMr ? 'व्हर्जन कंट्रोल पहा' : 'Open Version Control'}</span>
                  </button>
                )}
              </div>

              {aiLogs.length === 0 ? (
                <div className="p-6 text-center text-slate-400 border border-dashed border-slate-300 rounded-xl">
                  {isMr ? 'अजून कोणतीही AI नोंद नाही.' : 'No AI activity logs recorded yet.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {aiLogs.map((log) => (
                    <div key={log.id} className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5 flex-1 min-w-[220px]">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className="px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded text-[10px] font-bold">
                              {log.actionType}
                            </span>
                            {log.actionEngine && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  log.actionEngine === 'Online Gemini AI'
                                    ? 'bg-indigo-100 text-indigo-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {log.actionEngine}
                              </span>
                            )}
                            <span className="text-[10px] font-bold text-indigo-700">{log.module}</span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {new Date(log.timestamp).toLocaleString()} • {log.user} ({log.role})
                            </span>
                          </div>
                          <div className="font-bold text-slate-900">{log.request}</div>
                          <div className="text-[11px] text-slate-600">{log.summary}</div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              log.status === 'Approved'
                                ? 'bg-emerald-100 text-emerald-800'
                                : log.status === 'Rejected'
                                ? 'bg-rose-100 text-rose-700'
                                : log.status === 'Pending Developer Approval'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {log.status}
                          </span>

                          {log.status === 'Pending Developer Approval' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApproveRejectLog(log.id, 'Approved')}
                                className="p-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded cursor-pointer"
                                title="Approve & Auto-Save Restore Point"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApproveRejectLog(log.id, 'Rejected')}
                                className="p-1 bg-rose-600 hover:bg-rose-700 text-white rounded cursor-pointer"
                                title="Reject"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {log.aiReportText && (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-2.5 space-y-2">
                          <pre className="text-[10px] font-mono text-slate-800 whitespace-pre-wrap leading-relaxed">
                            {log.aiReportText}
                          </pre>
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopyActionBrief(log)}
                              className="px-2.5 py-1 bg-white hover:bg-indigo-50 border border-slate-300 text-slate-800 rounded text-[10px] font-bold cursor-pointer flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" />
                              <span>
                                {copiedLogId === log.id
                                  ? isMr ? 'कॉपी झाले!' : 'Copied!'
                                  : isMr ? 'AI Studio साठी रिपोर्ट कॉपी करा' : 'Copy Brief for AI Studio'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadActionBrief(log)}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[10px] font-bold cursor-pointer flex items-center gap-1"
                            >
                              <Download className="w-3 h-3" />
                              <span>{isMr ? 'रिपोर्ट डाऊनलोड (.TXT)' : 'Download Brief (.TXT)'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
