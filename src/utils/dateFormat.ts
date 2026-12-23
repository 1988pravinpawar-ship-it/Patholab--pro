export type DisplayDateFormat = 'DD-MM-YYYY' | 'DD/MM/YYYY' | 'DD MMM YYYY' | 'YYYY-MM-DD';

export const DEFAULT_DISPLAY_DATE_FORMAT: DisplayDateFormat = 'DD-MM-YYYY';

export const DATE_FORMAT_OPTIONS: Array<{ value: DisplayDateFormat; label: string; example: string }> = [
  { value: 'DD-MM-YYYY', label: 'DD-MM-YYYY (Day-Month-Year)', example: '22-12-2026' },
  { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY (Day/Month/Year)', example: '22/12/2026' },
  { value: 'DD MMM YYYY', label: 'DD MMM YYYY (22 Dec 2026)', example: '22 Dec 2026' },
  { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (Year-Month-Day)', example: '2026-12-22' },
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Safely parses common date strings (YYYY-MM-DD, ISO timestamps, DD-MM-YYYY, DD/MM/YYYY)
 * without browser timezone shifting.
 */
export function parseDateParts(raw?: string): { year: number; month: number; day: number } | null {
  const s = String(raw || '').trim();
  if (!s || s === '-') return null;

  // YYYY-MM-DD or ISO YYYY-MM-DDTHH:mm:ss...
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    if (year >= 1900 && year <= 2200 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10);
    const year = parseInt(dmyMatch[3], 10);
    if (year >= 1900 && year <= 2200 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }

  // Fallback native Date parse
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return {
      year: parsed.getFullYear(),
      month: parsed.getMonth() + 1,
      day: parsed.getDate(),
    };
  }
  return null;
}

/**
 * Formats any report/bill/WhatsApp/PDF/Word date consistently according to LabSettings.dateFormat.
 * Default format is DD-MM-YYYY.
 */
export function formatDisplayDate(
  raw?: string,
  format: DisplayDateFormat = DEFAULT_DISPLAY_DATE_FORMAT
): string {
  const s = String(raw || '').trim();
  if (!s || s === '-') return s || '-';
  const parts = parseDateParts(s);
  if (!parts) return s;

  const dd = String(parts.day).padStart(2, '0');
  const mm = String(parts.month).padStart(2, '0');
  const yyyy = String(parts.year);

  switch (format) {
    case 'DD/MM/YYYY':
      return `${dd}/${mm}/${yyyy}`;
    case 'DD MMM YYYY':
      return `${dd} ${SHORT_MONTHS[parts.month - 1] || mm} ${yyyy}`;
    case 'YYYY-MM-DD':
      return `${yyyy}-${mm}-${dd}`;
    case 'DD-MM-YYYY':
    default:
      return `${dd}-${mm}-${yyyy}`;
  }
}

export function getStoredDateFormat(): DisplayDateFormat {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_DISPLAY_DATE_FORMAT;
    const raw = localStorage.getItem('patholab_settings_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      const fmt = parsed?.dateFormat;
      if (fmt === 'DD-MM-YYYY' || fmt === 'DD/MM/YYYY' || fmt === 'DD MMM YYYY' || fmt === 'YYYY-MM-DD') {
        return fmt;
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_DISPLAY_DATE_FORMAT;
}
