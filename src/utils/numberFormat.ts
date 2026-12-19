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
