/**
 * Smart number formatting strictly driven by the parameter's reference range style.
 * Example:
 * - Reference Range "4,000 - 11,000" (contains comma) -> formats "27900" as "27,900", "150000" as "1,50,000".
 * - Reference Range "12.0 - 15.5" (no comma)        -> leaves "12.4" untouched without commas.
 */

export function rangeUsesCommaFormatting(normalRange?: string): boolean {
  if (!normalRange) return false;
  return /\d,\d/.test(normalRange);
}

/**
 * Formats a numeric string using Indian comma grouping (e.g., 4,000 | 27,900 | 1,50,000 | 12,34,567)
 * while preserving leading minus signs, decimal portions, and trailing decimal points during live typing.
 */
export function formatIndianCommaString(raw: string): string {
  const s = String(raw ?? '').trim();
  if (!s) return s;

  // Match optional inequality prefix (<, >, <=, >=), optional sign, integer digits, optional decimal part
  const match = s.match(/^([<>]=?\s*)?(-?)(\d[\d,]*)(\.\d*)?$/);
  if (!match) return raw;

  const prefix = match[1] || '';
  const sign = match[2] || '';
  const intDigits = match[3].replace(/,/g, '');
  const decPart = match[4] || '';

  if (intDigits.length <= 3) {
    return `${prefix}${sign}${intDigits}${decPart}`;
  }

  const lastThree = intDigits.slice(-3);
  const rest = intDigits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${prefix}${sign}${rest},${lastThree}${decPart}`;
}

/**
 * Formats a result value with Indian commas ONLY if its reference range contains comma-formatted numbers.
 */
export function formatResultMatchingRange(value: string, normalRange?: string): string {
  if (!value) return value;
  if (!rangeUsesCommaFormatting(normalRange)) return value;
  return formatIndianCommaString(value);
}

/**
 * Parses optional "min - max", "< max", "> min" numeric bounds from an edited reference range string.
 * Supports comma-formatted numbers like "4,000 - 11,000" or "1,50,000 - 4,50,000".
 */
export function parseRangeBounds(rangeStr?: string): { min?: number; max?: number } {
  const clean = String(rangeStr || '').trim();
  if (!clean || clean === '-' || clean === '—') {
    return {};
  }
  const normalized = clean.replace(/,/g, '');

  const betweenMatch = normalized.match(/(-?\d+(?:\.\d+)?)\s*(?:-|–|—|\bto\b)\s*(-?\d+(?:\.\d+)?)/i);
  if (betweenMatch) {
    const min = parseFloat(betweenMatch[1]);
    const max = parseFloat(betweenMatch[2]);
    if (!isNaN(min) && !isNaN(max) && min <= max) {
      return { min, max };
    }
  }

  const ltMatch = normalized.match(/^(?:<|<=|up\s*to|upto|below)\s*(-?\d+(?:\.\d+)?)/i);
  if (ltMatch) {
    const max = parseFloat(ltMatch[1]);
    if (!isNaN(max)) return { max };
  }

  const gtMatch = normalized.match(/^(?:>|>=|above)\s*(-?\d+(?:\.\d+)?)/i);
  if (gtMatch) {
    const min = parseFloat(gtMatch[1]);
    if (!isNaN(min)) return { min };
  }

  return {};
}

/**
 * Converts a rupee amount to official Indian-numbering English words for Bills & Receipts.
 * Example: 1000 -> "Rupees One Thousand Only", 350 -> "Rupees Three Hundred Fifty Only".
 */
export function convertAmountToWordsEnglish(amount: number): string {
  const safeNum = Number(amount);
  if (!Number.isFinite(safeNum) || safeNum <= 0) return 'Zero Rupees Only';

  const a = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const b = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];

  const inWords = (num: number): string => {
    if (num < 20) return a[num];
    const tens = Math.floor(num / 10);
    const ones = num % 10;
    return `${b[tens]} ${a[ones]}`.trim();
  };

  const rounded = Math.floor(Math.round(safeNum));
  if (rounded <= 0) return 'Zero Rupees Only';

  const crore = Math.floor(rounded / 10000000);
  const lakh = Math.floor((rounded % 10000000) / 100000);
  const thousand = Math.floor((rounded % 100000) / 1000);
  const hundred = Math.floor((rounded % 1000) / 100);
  const rest = rounded % 100;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${inWords(crore)} Crore`);
  if (lakh > 0) parts.push(`${inWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${inWords(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${inWords(hundred)} Hundred`);
  if (rest > 0) parts.push(inWords(rest));

  return `Rupees ${parts.join(' ')} Only`;
}

/**
 * Normalizes an amount-in-words string so stale numeric placeholders like "Rupees 1000 Only"
 * always render in proper English words across PDF, Word, WhatsApp, and Bill Print.
 */
export function normalizeAmountInWords(rawWords?: string, fallbackAmount?: number): string {
  const trimmed = String(rawWords || '').trim();
  if (!trimmed || /^rupees\s+\d[\d,.\s]*only$/i.test(trimmed)) {
    return convertAmountToWordsEnglish(Number(fallbackAmount) || 0);
  }
  return trimmed;
}

