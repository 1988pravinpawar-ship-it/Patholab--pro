/**
 * CORE FOUNDATION MODULE — PERMANENT B&W PRINT FORMAT STANDARD
 * ============================================================
 * Single source of truth for PathoLab Pro's permanent Print, PDF & Word (.docx)
 * Black & White laser-printer-safe formatting standard.
 *
 * STANDING RULES:
 * 1. Zero grey background fills/stripes on Report category bars, Bill headers,
 *    totals rows, or info boxes (B&W printers render light grey as muddy bands).
 * 2. Highlight headings/categories using pure #000000 bold text at the SAME
 *    compact font size (never enlarge headings just to stand out).
 * 3. No extra horizontal lines between test rows, below report banner, around
 *    category headings, or under sub-headings (keep only lab header divider,
 *    table column header rule, and footer divider).
 * 4. Bill Patient/Doctor box uses 64%/36% split with NO vertical middle line
 *    and left-aligned Patient ID + Age/Sex stacked cleanly under each other.
 * 5. Report & Bill QR code keeps "SCAN & PAY" title size unchanged, while
 *    rendering Payee Name, UPI ID, and subtext compact & cleanly readable.
 * 6. Calculated stamp/signature clearance space (min 18mm blank above line
 *    when no signature image is printed) with neatly centered names below.
 * 7. Vertical barcode stands on the far right side in Print, PDF & Word (.docx)
 *    unless the user explicitly sets placement to 'below-doctor'.
 */

export const PRINT_FORMAT_CORE_RULES = Object.freeze({
  BW_LASER_SAFE_NO_GREY_FILLS: true,
  PURE_BLACK_BOLD_HEADINGS_SAME_SIZE: true,
  NO_EXTRA_HORIZONTAL_LINES: true,
  BILL_PATIENT_SPLIT_LEFT_PCT: 64,
  BILL_PATIENT_SPLIT_RIGHT_PCT: 36,
  BILL_PATIENT_NO_MIDDLE_DIVIDER: true,
  BILL_RIGHT_STACK_LEFT_ALIGNED: true,
  QR_TITLE_KEEP_ORIGINAL_SIZE: true,
  QR_COMPACT_META_TEXT: true,
  MIN_SIGNATURE_STAMP_SPACE_MM: 18,
  WORD_BARCODE_RIGHT_COLUMN_DEFAULT: true,
});

export type PrintColorMode = 'bw' | 'color';

export interface PrintPalette {
  mode: PrintColorMode;
  headerTitle: string;
  headerSub: string;
  accentBorder: string;
  bannerBg: string;
  bannerText: string;
  categoryBg: string;
  categoryText: string;
  subHeadingText: string;
  normalResult: string;
  highResult: string;
  lowResult: string;
  flagHigh: string;
  flagLow: string;
  qrTitle: string;
  qrBorder: string;
  billHeaderBg: string;
  billHeaderText: string;
  billNetBg: string;
  billNetText: string;
  billPaidBadge: string;
  billDueBadge: string;
}

export const PRINT_COLOR_PALETTES: Record<PrintColorMode, PrintPalette> = Object.freeze({
  bw: Object.freeze({
    mode: 'bw',
    headerTitle: '#000000',
    headerSub: '#000000',
    accentBorder: '#000000',
    bannerBg: '#FFFFFF',
    bannerText: '#000000',
    categoryBg: '#FFFFFF',
    categoryText: '#000000',
    subHeadingText: '#000000',
    normalResult: '#000000',
    highResult: '#000000',
    lowResult: '#000000',
    flagHigh: '#000000',
    flagLow: '#000000',
    qrTitle: '#000000',
    qrBorder: '#000000',
    billHeaderBg: '#FFFFFF',
    billHeaderText: '#000000',
    billNetBg: '#FFFFFF',
    billNetText: '#000000',
    billPaidBadge: '#000000',
    billDueBadge: '#000000',
  }),
  color: Object.freeze({
    mode: 'color',
    headerTitle: '#0F4C81',
    headerSub: '#334155',
    accentBorder: '#0F4C81',
    bannerBg: '#EFF6FF',
    bannerText: '#0F4C81',
    categoryBg: '#F1F5F9',
    categoryText: '#1E3A8A',
    subHeadingText: '#0F766E',
    normalResult: '#0F172A',
    highResult: '#DC2626',
    lowResult: '#1D4ED8',
    flagHigh: '#DC2626',
    flagLow: '#1D4ED8',
    qrTitle: '#0F766E',
    qrBorder: '#0F766E',
    billHeaderBg: '#EFF6FF',
    billHeaderText: '#0F4C81',
    billNetBg: '#EFF6FF',
    billNetText: '#0F4C81',
    billPaidBadge: '#15803D',
    billDueBadge: '#DC2626',
  }),
});

export function getPrintPalette(mode?: PrintColorMode | null): PrintPalette {
  return mode === 'color' ? PRINT_COLOR_PALETTES.color : PRINT_COLOR_PALETTES.bw;
}

export function verifyCorePrintFormatRules(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!PRINT_FORMAT_CORE_RULES.BW_LASER_SAFE_NO_GREY_FILLS) {
    errors.push('BW_LASER_SAFE_NO_GREY_FILLS must stay true');
  }
  if (!PRINT_FORMAT_CORE_RULES.NO_EXTRA_HORIZONTAL_LINES) {
    errors.push('NO_EXTRA_HORIZONTAL_LINES must stay true');
  }
  if (!PRINT_FORMAT_CORE_RULES.BILL_PATIENT_NO_MIDDLE_DIVIDER) {
    errors.push('BILL_PATIENT_NO_MIDDLE_DIVIDER must stay true');
  }
  if (!PRINT_FORMAT_CORE_RULES.BILL_RIGHT_STACK_LEFT_ALIGNED) {
    errors.push('BILL_RIGHT_STACK_LEFT_ALIGNED must stay true');
  }
  if (PRINT_FORMAT_CORE_RULES.MIN_SIGNATURE_STAMP_SPACE_MM < 15) {
    errors.push('MIN_SIGNATURE_STAMP_SPACE_MM must be >= 15mm for rubber stamp clearance');
  }
  return { ok: errors.length === 0, errors };
}
