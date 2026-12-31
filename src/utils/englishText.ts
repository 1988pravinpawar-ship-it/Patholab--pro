import type { LabSettings } from '../types/pathology';

const KNOWN_MR_TO_EN: Array<[string, string]> = [
  ['पवार पॅथॉलॉजी लॅबोरेटरी व डायग्नोस्टिक सेंटर', 'Pawar Pathology Laboratory & Diagnostic Center'],
  ['पवार पॅथॉलॉजी लॅबोरेटरी', 'Pawar Pathology Laboratory'],
  ['अचूक निदान • तत्पर सेवा • अत्याधुनिक तंत्रज्ञान', 'Accurate Diagnosis • Prompt Service • Modern Technology'],
  ['पवार हॉस्पिटल समोर, मेन रोड, महाराष्ट्र', 'Opposite Pawar Hospital, Main Road, Maharashtra'],
  ['डॉ. प्रवीण पवार / कन्सल्टंट पॅथॉलॉजिस्ट', 'Dr. Pravin Pawar / Consultant Pathologist'],
  ['प्रवीण पवार (DMLT, B.Sc.)', 'Pravin Pawar (DMLT, B.Sc.)'],
  ['लॅब प्रक्रिया व इतर खर्च', 'Lab Processing Expense'],
  ['लॅब साहित्य', 'Lab Material'],
  ['ज्येष्ठ नागरिक / १०% विशेष सवलत लागू केली आहे.', 'Senior Citizen / 10% special discount applied.'],
  ['रुग्ण नाव', 'Patient Name'],
  ['Self / स्वतः', 'Self'],
  ['स्वतः', 'Self'],
  ['कोरी सही', 'Blank Sign'],
  ['Dr. आनंद जोशी (M.D. Med)', 'Dr. Anand Joshi (M.D. Med)'],
  ['Dr. एस. के. कुलकर्णी (M.B.B.S)', 'Dr. S. K. Kulkarni (M.B.B.S)'],
  ['Dr. राहुल पाटील (M.S. Surg)', 'Dr. Rahul Patil (M.S. Surg)'],
  ['Dr. सौ. प्रिया देशमुख (D.G.O.)', 'Dr. Priya Deshmukh (D.G.O.)'],
  ['Dr. अमित शिंदे (B.A.M.S.)', 'Dr. Amit Shinde (B.A.M.S.)'],
  ['Dr. व्ही. एन. पवार (M.D. Path)', 'Dr. V. N. Pawar (M.D. Path)'],
  ['Dr. महेश कुलकर्णी (M.B.B.S., D.C.H.)', 'Dr. Mahesh Kulkarni (M.B.B.S., D.C.H.)'],
  ['प्रवीण पवार (DMLT)', 'Pravin Pawar (DMLT)'],
  ['डॉ. सचिन एम. कुलकर्णी (M.D. Path)', 'Dr. Sachin M. Kulkarni (M.D. Path)'],
  ['डॉ. आनंद जोशी (M.D. Medicine)', 'Dr. Anand Joshi (M.D. Medicine)'],
];

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

export function hasDevanagari(text?: string | null): boolean {
  if (!text) return false;
  return DEVANAGARI_REGEX.test(text);
}

/**
 * Translates known Marathi defaults to clean English and strips Devanagari
 * parentheticals (e.g. "/ स्वतः") when English mode is active.
 */
export function toEnglishText(text?: string | null, fallback = ''): string {
  if (!text) return fallback;
  let out = String(text).trim();
  if (!out) return fallback;

  out = out.replace(/\s*\/\s*स्वतः\s*/g, '').trim();
  for (const [mr, en] of KNOWN_MR_TO_EN) {
    if (out === mr) return en;
    if (out.includes(mr)) {
      out = out.split(mr).join(en);
    }
  }

  // If mixed English + Devanagari note remains (e.g., "Normal (मराठी)"), strip Devanagari segment
  if (DEVANAGARI_REGEX.test(out)) {
    const strippedParens = out.replace(/\([^)]*[\u0900-\u097F][^)]*\)/g, '').trim();
    if (strippedParens && !DEVANAGARI_REGEX.test(strippedParens)) {
      return strippedParens;
    }
    const strippedInline = out
      .replace(/[\u0900-\u097F]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s•,|/-]+|[\s•,|/-]+$/g, '')
      .trim();
    return strippedInline || fallback;
  }

  return out;
}

export function localizeText(
  text: string | undefined | null,
  language: 'mr' | 'en',
  fallback = ''
): string {
  if (language === 'mr') return text ?? fallback;
  return toEnglishText(text, fallback);
}

export function localizeExpenseName(name: string | undefined | null, language: 'mr' | 'en'): string {
  if (language === 'mr') return name ?? 'लॅब प्रक्रिया व इतर खर्च';
  return toEnglishText(name, 'Lab Processing Expense');
}

export function localizeSettingsForLanguage(settings: LabSettings, language: 'mr' | 'en'): LabSettings {
  if (language === 'mr') return settings;
  return {
    ...settings,
    labName: toEnglishText(settings.labName, 'Pawar Pathology Laboratory'),
    labNameMarathi: '',
    tagline: toEnglishText(settings.tagline, ''),
    address: toEnglishText(settings.address, ''),
    pathologistName: toEnglishText(settings.pathologistName, 'Dr. Pravin Pawar / Consultant Pathologist'),
    technicianName: toEnglishText(settings.technicianName, 'Pravin Pawar (DMLT, B.Sc.)'),
    defaultExpenseName: toEnglishText(settings.defaultExpenseName, 'Lab Processing Expense'),
  };
}
